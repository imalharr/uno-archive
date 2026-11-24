import { create } from 'zustand';
import {
  AckResponse,
  GameEvent,
  GameStatePayload,
  MatchOverPayload,
  Mode,
  PlayerNotice,
  RoomStatePayload,
  RoundOverPayload,
  Settings,
} from '@uno-archive/shared';
import {
  AppSocket,
  createAppSocket,
  emitWithAck,
  pingServerHealth,
} from '../services/socket';

export interface StoredSession {
  code: string;
  playerToken: string;
  playerId: string;
  name: string;
}

const SESSION_KEY = 'uno_archive_session_v1';
const LAST_NAME_KEY = 'uno_archive_last_name_v1';
const COLORBLIND_KEY = 'uno_archive_colorblind_v1';

export function loadStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (parsed.code && parsed.playerToken && parsed.playerId && parsed.name) {
      return parsed as StoredSession;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_KEY);
    } else {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      localStorage.setItem(LAST_NAME_KEY, session.name);
    }
  } catch {
    // Ignore storage errors in private mode
  }
}

export function loadLastName(): string {
  try {
    return localStorage.getItem(LAST_NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function loadColorBlindMode(): boolean {
  try {
    return localStorage.getItem(COLORBLIND_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveColorBlindMode(enabled: boolean): void {
  try {
    localStorage.setItem(COLORBLIND_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

export function computeClockOffset(serverTime: number, localNow = Date.now()): number {
  return serverTime - localNow;
}

export function estimateServerNow(clockOffsetMs: number, localNow = Date.now()): number {
  return localNow + clockOffsetMs;
}

export function formatErrorCode(code: string, fallback: string): string {
  switch (code) {
    case 'ROOM_NOT_FOUND':
      return 'No room was found with that code.';
    case 'ROOM_FULL':
      return 'That room is already full.';
    case 'SERVER_FULL':
      return 'The server is at capacity right now. Try again shortly.';
    case 'NAME_TAKEN':
      return 'That name is already taken in this room.';
    case 'NOT_HOST':
      return 'Only the host can do that.';
    case 'GAME_IN_PROGRESS':
      return 'That game is already in progress.';
    case 'NOT_ENOUGH_PLAYERS':
      return 'At least 2 players (including bots) are needed to start.';
    case 'INVALID_TOKEN':
      return 'Your previous session expired. Join or create a room again.';
    case 'RATE_LIMITED':
      return 'Slow down a moment and try again.';
    default:
      return fallback;
  }
}

export type ServerWakeStatus = 'idle' | 'waking' | 'ready';
export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

interface AppStoreState {
  socket: AppSocket | null;
  wakeStatus: ServerWakeStatus;
  wakeStartedAt: number | null;
  connectionStatus: ConnectionStatus;
  session: StoredSession | null;
  roomState: RoomStatePayload | null;
  gameState: GameStatePayload | null;
  lastSeq: number;
  lastEvents: GameEvent[];
  roundOver: RoundOverPayload | null;
  matchOver: MatchOverPayload | null;
  notices: PlayerNotice[];
  clockOffsetMs: number;
  errorMessage: string | null;
  colorBlindMode: boolean;

  initWakeAndSocket: () => Promise<void>;
  setColorBlindMode: (enabled: boolean) => void;
  clearError: () => void;
  createRoom: (opts: {
    playerName: string;
    roomName?: string;
    mode?: Mode;
    maxSeats?: number;
  }) => Promise<AckResponse<{ code: string; playerId: string; playerToken: string }>>;
  joinRoom: (
    code: string,
    playerName: string,
  ) => Promise<AckResponse<{ code: string; playerId: string; playerToken: string }>>;
  resumeSession: (code: string, playerToken: string) => Promise<AckResponse<{ code: string; playerId: string }>>;
  leaveRoom: () => Promise<void>;
  renameRoom: (roomName: string) => Promise<AckResponse>;
  setMode: (mode: Mode) => Promise<AckResponse>;
  updateSettings: (settings?: Partial<Settings>, maxSeats?: number) => Promise<AckResponse>;
  setBots: (count: number) => Promise<AckResponse>;
  kickPlayer: (playerId: string) => Promise<AckResponse>;
  startGame: () => Promise<AckResponse>;
  setAfk: (afk: boolean) => Promise<AckResponse>;
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  socket: null,
  wakeStatus: 'idle',
  wakeStartedAt: null,
  connectionStatus: 'disconnected',
  session: loadStoredSession(),
  roomState: null,
  gameState: null,
  lastSeq: 0,
  lastEvents: [],
  roundOver: null,
  matchOver: null,
  notices: [],
  clockOffsetMs: 0,
  errorMessage: null,
  colorBlindMode: loadColorBlindMode(),

  setColorBlindMode: (enabled) => {
    saveColorBlindMode(enabled);
    set({ colorBlindMode: enabled });
  },

  clearError: () => set({ errorMessage: null }),

  initWakeAndSocket: async () => {
    if (get().socket) return;

    set({ wakeStatus: 'waking', wakeStartedAt: Date.now() });
    let awake = await pingServerHealth();
    while (!awake) {
      await new Promise((r) => setTimeout(r, 1500));
      awake = await pingServerHealth();
    }
    set({ wakeStatus: 'ready', connectionStatus: 'connecting' });

    const socket = createAppSocket();

    socket.on('connect', () => {
      set({ connectionStatus: 'connected' });
      const existing = get().session;
      if (existing) {
        void get().resumeSession(existing.code, existing.playerToken);
      }
    });

    socket.on('disconnect', () => {
      set({ connectionStatus: 'reconnecting' });
    });

    socket.on('roomState', (payload) => {
      set((s) => ({
        roomState: payload,
        ...(payload.status === 'lobby' ? { gameState: null, roundOver: null, matchOver: null, lastSeq: 0 } : {}),
        notices: s.notices,
      }));
    });

    socket.on('gameState', (payload) => {
      const prevSeq = get().lastSeq;
      if (payload.seq < prevSeq) {
        // Ignore stale update
        return;
      }
      const offset = computeClockOffset(payload.serverTime);
      set({
        gameState: payload,
        lastSeq: payload.seq,
        clockOffsetMs: offset,
      });
      if (prevSeq > 0 && payload.seq > prevSeq + 1) {
        // Gap detected -> request full sync
        void emitWithAck(socket, 'requestSync', {});
      }
    });

    socket.on('events', (payload) => {
      set({ lastEvents: payload.events });
    });

    socket.on('playerNotice', (notice) => {
      set((s) => ({ notices: [...s.notices.slice(-24), notice] }));
    });

    socket.on('roundOver', (payload) => {
      set({ roundOver: payload });
    });

    socket.on('matchOver', (payload) => {
      set({ matchOver: payload });
    });

    socket.on('kicked', (payload) => {
      saveStoredSession(null);
      set({
        session: null,
        roomState: null,
        gameState: null,
        lastSeq: 0,
        errorMessage: payload.reason || 'You were removed from the room.',
      });
    });

    set({ socket });
    socket.connect();
  },

  createRoom: async (opts) => {
    const socket = get().socket;
    if (!socket) {
      return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected to server' };
    }
    const res = await emitWithAck<{ code: string; playerId: string; playerToken: string }>(
      socket,
      'createRoom',
      opts,
    );
    if (res.ok) {
      const session: StoredSession = {
        code: res.code,
        playerId: res.playerId,
        playerToken: res.playerToken,
        name: opts.playerName,
      };
      saveStoredSession(session);
      set({ session, errorMessage: null, notices: [] });
    } else {
      set({ errorMessage: formatErrorCode(res.code, res.message) });
    }
    return res;
  },

  joinRoom: async (code, playerName) => {
    const socket = get().socket;
    if (!socket) {
      return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected to server' };
    }
    const res = await emitWithAck<{ code: string; playerId: string; playerToken: string }>(
      socket,
      'joinRoom',
      { code, playerName },
    );
    if (res.ok) {
      const session: StoredSession = {
        code: res.code,
        playerId: res.playerId,
        playerToken: res.playerToken,
        name: playerName,
      };
      saveStoredSession(session);
      set({ session, errorMessage: null, notices: [] });
    } else {
      set({ errorMessage: formatErrorCode(res.code, res.message) });
    }
    return res;
  },

  resumeSession: async (code, playerToken) => {
    const socket = get().socket;
    if (!socket) {
      return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected to server' };
    }
    const res = await emitWithAck<{ code: string; playerId: string }>(socket, 'resume', {
      code,
      playerToken,
    });
    if (!res.ok) {
      saveStoredSession(null);
      set({
        session: null,
        roomState: null,
        gameState: null,
        lastSeq: 0,
        errorMessage: formatErrorCode(res.code, res.message),
      });
    }
    return res;
  },

  leaveRoom: async () => {
    const socket = get().socket;
    if (socket) {
      await emitWithAck(socket, 'leaveRoom', {});
    }
    saveStoredSession(null);
    set({
      session: null,
      roomState: null,
      gameState: null,
      lastSeq: 0,
      notices: [],
      roundOver: null,
      matchOver: null,
    });
  },

  renameRoom: async (roomName) => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    return emitWithAck(socket, 'renameRoom', { roomName });
  },

  setMode: async (mode) => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    return emitWithAck(socket, 'setMode', { mode });
  },

  updateSettings: async (settings, maxSeats) => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    return emitWithAck(socket, 'updateSettings', {
      ...(settings ? { settings } : {}),
      ...(maxSeats !== undefined ? { maxSeats } : {}),
    });
  },

  setBots: async (count) => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    return emitWithAck(socket, 'setBots', { count });
  },

  kickPlayer: async (playerId) => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    return emitWithAck(socket, 'kickPlayer', { playerId });
  },

  startGame: async () => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    const res = await emitWithAck(socket, 'startGame', {});
    if (!res.ok) {
      set({ errorMessage: formatErrorCode(res.code, res.message) });
    }
    return res;
  },

  setAfk: async (afk) => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    return emitWithAck(socket, 'setAfk', { afk });
  },
}));
