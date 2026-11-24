import { create } from 'zustand';
import {
  AckResponse,
  ChatMessage,
  ClientActionIntent,
  GameEvent,
  GameStatePayload,
  MatchOverPayload,
  Mode,
  PlayerNotice,
  ReactionBroadcast,
  ReactionId,
  RoomStatePayload,
  RoundOverPayload,
  Settings,
} from '@uno-archive/shared';
import { AnimationSpeed } from '../services/animationQueue';
import { audioEngine } from '../services/audio';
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

export interface ClientPrefs {
  colorBlindMode: boolean;
  soundVolume: number;
  soundMuted: boolean;
  ambientSound: boolean;
  animationSpeed: AnimationSpeed;
}

const SESSION_KEY = 'uno_archive_session_v1';
const LAST_NAME_KEY = 'uno_archive_last_name_v1';
const PREFS_KEY = 'uno_archive_prefs_v1';

const DEFAULT_PREFS: ClientPrefs = {
  colorBlindMode: false,
  soundVolume: 0.4,
  soundMuted: false,
  ambientSound: false,
  animationSpeed: 'normal',
};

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
    // Ignore storage errors
  }
}

export function loadLastName(): string {
  try {
    return localStorage.getItem(LAST_NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function loadPrefs(): ClientPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<ClientPrefs>) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePrefs(prefs: ClientPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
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
    case 'NOT_YOUR_TURN':
      return 'It is not your turn right now.';
    case 'ILLEGAL_ACTION':
      return 'That move is no longer legal.';
    default:
      return fallback;
  }
}

export type ServerWakeStatus = 'idle' | 'waking' | 'ready';
export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting';

export interface ActiveReaction extends ReactionBroadcast {
  expiresAt: number;
}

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
  chatMessages: ChatMessage[];
  chatOpen: boolean;
  unreadChat: number;
  activeReactions: Record<string, ActiveReaction>;
  clockOffsetMs: number;
  actionInFlight: boolean;
  errorMessage: string | null;
  toastMessage: string | null;
  colorBlindMode: boolean;
  soundVolume: number;
  soundMuted: boolean;
  ambientSound: boolean;
  animationSpeed: AnimationSpeed;

  initWakeAndSocket: () => Promise<void>;
  setColorBlindMode: (enabled: boolean) => void;
  setSoundVolume: (vol: number) => void;
  setSoundMuted: (muted: boolean) => void;
  setAmbientSound: (enabled: boolean) => void;
  setAnimationSpeed: (speed: AnimationSpeed) => void;
  setChatOpen: (open: boolean) => void;
  showToast: (msg: string | null) => void;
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
  sendAction: (intent: ClientActionIntent) => Promise<AckResponse>;
  nextRound: () => Promise<AckResponse>;
  rematch: () => Promise<AckResponse>;
  sendChat: (text: string) => Promise<AckResponse>;
  sendReaction: (reactionId: ReactionId) => Promise<AckResponse>;
  requestSync: () => Promise<AckResponse>;
}

const initialPrefs = loadPrefs();
audioEngine.configure({
  volume: initialPrefs.soundVolume,
  muted: initialPrefs.soundMuted,
  ambient: initialPrefs.ambientSound,
});

function persistCurrentPrefs(get: () => AppStoreState): void {
  const s = get();
  const prefs: ClientPrefs = {
    colorBlindMode: s.colorBlindMode,
    soundVolume: s.soundVolume,
    soundMuted: s.soundMuted,
    ambientSound: s.ambientSound,
    animationSpeed: s.animationSpeed,
  };
  savePrefs(prefs);
  audioEngine.configure({
    volume: prefs.soundVolume,
    muted: prefs.soundMuted,
    ambient: prefs.ambientSound,
  });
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
  chatMessages: [],
  chatOpen: false,
  unreadChat: 0,
  activeReactions: {},
  clockOffsetMs: 0,
  actionInFlight: false,
  errorMessage: null,
  toastMessage: null,
  ...initialPrefs,

  setColorBlindMode: (enabled) => {
    set({ colorBlindMode: enabled });
    persistCurrentPrefs(get);
  },
  setSoundVolume: (vol) => {
    set({ soundVolume: vol });
    persistCurrentPrefs(get);
  },
  setSoundMuted: (muted) => {
    set({ soundMuted: muted });
    persistCurrentPrefs(get);
  },
  setAmbientSound: (enabled) => {
    set({ ambientSound: enabled });
    persistCurrentPrefs(get);
  },
  setAnimationSpeed: (speed) => {
    set({ animationSpeed: speed });
    persistCurrentPrefs(get);
  },
  setChatOpen: (open) => {
    set((s) => ({ chatOpen: open, unreadChat: open ? 0 : s.unreadChat }));
  },
  showToast: (msg) => set({ toastMessage: msg }),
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
      set({ connectionStatus: 'reconnecting', actionInFlight: false });
    });

    socket.on('roomState', (payload) => {
      set((s) => ({
        roomState: payload,
        chatMessages: payload.chatHistory ? payload.chatHistory : s.chatMessages,
        ...(payload.status === 'lobby'
          ? { gameState: null, roundOver: null, matchOver: null, lastSeq: 0, lastEvents: [] }
          : {}),
      }));
    });

    socket.on('gameState', (payload) => {
      const prevSeq = get().lastSeq;
      if (payload.seq < prevSeq) return;
      const offset = computeClockOffset(payload.serverTime);
      set({
        gameState: payload,
        lastSeq: payload.seq,
        clockOffsetMs: offset,
        ...(payload.view.phase === 'play' ? { roundOver: null, matchOver: null } : {}),
      });
      if (prevSeq > 0 && payload.seq > prevSeq + 1) {
        void emitWithAck(socket, 'requestSync', {});
      }
    });

    socket.on('events', (payload) => {
      set({ lastEvents: payload.events });
    });

    socket.on('chatMessage', (msg) => {
      set((s) => ({
        chatMessages: [...s.chatMessages.slice(-49), msg],
        unreadChat: s.chatOpen ? 0 : s.unreadChat + 1,
      }));
    });

    socket.on('reaction', (payload) => {
      const expiresAt = Date.now() + 2100;
      set((s) => ({
        activeReactions: {
          ...s.activeReactions,
          [payload.playerId]: { ...payload, expiresAt },
        },
      }));
      window.setTimeout(() => {
        set((s) => {
          const current = s.activeReactions[payload.playerId];
          if (!current || current.expiresAt > Date.now() + 50) return s;
          const next = { ...s.activeReactions };
          delete next[payload.playerId];
          return { activeReactions: next };
        });
      }, 2200);
    });

    socket.on('playerNotice', (notice) => {
      set((s) => {
        const isMyAfkReturn =
          notice.kind === 'afkOff' &&
          notice.playerId === s.session?.playerId &&
          notice.afkSummary;
        const welcomeMsg = isMyAfkReturn
          ? `Welcome back — autopilot played ${notice.afkSummary!.cardsPlayed} card${notice.afkSummary!.cardsPlayed === 1 ? '' : 's'} and drew ${notice.afkSummary!.cardsDrawn} while you were away.`
          : s.toastMessage;
        return {
          notices: [...s.notices.slice(-24), notice],
          toastMessage: welcomeMsg,
        };
      });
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
      set({ session, errorMessage: null, notices: [], chatMessages: [], unreadChat: 0 });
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
      set({ session, errorMessage: null, notices: [], chatMessages: [], unreadChat: 0 });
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
      chatMessages: [],
      unreadChat: 0,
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

  sendAction: async (intent) => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    if (get().actionInFlight) {
      return { ok: false, code: 'RATE_LIMITED', message: 'Action already in flight' };
    }
    set({ actionInFlight: true });
    try {
      const res = await emitWithAck(socket, 'action', intent);
      if (!res.ok) {
        audioEngine.play('illegalMove');
        set({ toastMessage: formatErrorCode(res.code, res.message) });
        if (res.code === 'ILLEGAL_ACTION') {
          void emitWithAck(socket, 'requestSync', {});
        }
      }
      return res;
    } finally {
      set({ actionInFlight: false });
    }
  },

  nextRound: async () => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    return emitWithAck(socket, 'nextRound', {});
  },

  rematch: async () => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    return emitWithAck(socket, 'rematch', {});
  },

  sendChat: async (text) => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    return emitWithAck(socket, 'chat', { text });
  },

  sendReaction: async (reactionId) => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    return emitWithAck(socket, 'reaction', { reactionId });
  },

  requestSync: async () => {
    const socket = get().socket;
    if (!socket) return { ok: false, code: 'INTERNAL_ERROR', message: 'Not connected' };
    return emitWithAck(socket, 'requestSync', {});
  },
}));
