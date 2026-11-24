import crypto from 'node:crypto';
import {
  Action,
  AckError,
  AckOk,
  AckResponse,
  applyAction,
  BotMemory,
  buildBotObservation,
  ChatMessage,
  chooseAfkAction,
  chooseBotAction,
  ClientActionIntent,
  computeBotDelayMs,
  createBotMemory,
  createGame,
  ErrorCode,
  EventsPayload,
  GameEvent,
  GameState,
  GameStatePayload,
  getLegalActions,
  MatchOverPayload,
  Mode,
  PlayerNotice,
  PlayerNoticeKind,
  ReactionBroadcast,
  ReactionId,
  resolveSettings,
  RoomSeatView,
  RoomStatePayload,
  RoundOverPayload,
  sanitizeRoomName,
  Settings,
  startNextRound,
  toEngineAction,
  updateBotMemory,
  viewFor,
} from '@uno-archive/shared';
import { BOT_NAMES } from './botNames.js';
import { TimerService } from './TimerService.js';

export type BotDecisionFn = (state: GameState, playerId: string) => Action | null;

export interface RoomTimingOptions {
  botMinDelayMs: number;
  botMaxDelayMs: number;
  afkDelayMs: number;
  hostMigrationDelayMs: number;
  roundAutoAdvanceMs: number;
  emptyLobbyCleanupMs: number;
  noHumansCleanupMs: number;
  chatRateLimitMs: number;
  reactionRateLimitMs: number;
}

export const DEFAULT_TIMING: RoomTimingOptions = {
  botMinDelayMs: 800,
  botMaxDelayMs: 1800,
  afkDelayMs: 1200,
  hostMigrationDelayMs: 60_000,
  roundAutoAdvanceMs: 15_000,
  emptyLobbyCleanupMs: 120_000,
  noHumansCleanupMs: 600_000,
  chatRateLimitMs: 700,
  reactionRateLimitMs: 400,
};

export interface RoomBroadcaster {
  sendRoomState(socketId: string, payload: RoomStatePayload): void;
  sendGameState(socketId: string, payload: GameStatePayload): void;
  sendEvents(socketId: string, payload: EventsPayload): void;
  sendChatMessage(socketId: string, payload: ChatMessage): void;
  sendReaction(socketId: string, payload: ReactionBroadcast): void;
  sendPlayerNotice(socketId: string, payload: PlayerNotice): void;
  sendRoundOver(socketId: string, payload: RoundOverPayload): void;
  sendMatchOver(socketId: string, payload: MatchOverPayload): void;
  sendKicked(socketId: string, reason: string): void;
  disconnectSocket(socketId: string): void;
}

interface SeatRecord {
  id: string;
  name: string;
  isBot: boolean;
  connected: boolean;
  afk: boolean;
  token: string | null;
  socketId: string | null;
  consecutiveTimeouts: number;
  lastChatAt: number;
  lastReactionAt: number;
  botMemory: BotMemory;
  botRng: number;
  lastBotReactionAt: number;
  afkCardsPlayed: number;
  afkCardsDrawn: number;
}

function fail(code: ErrorCode, message: string): AckError {
  return { ok: false, code, message };
}

function ok<T extends Record<string, unknown> = Record<string, never>>(
  data?: T,
): AckOk<T> {
  return { ok: true, ...(data ?? ({} as T)) };
}

function generateToken(): string {
  return crypto.randomBytes(16).toString('hex');
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function getActiveActorId(state: GameState): string | null {
  if (state.phase === 'roundOver' || state.phase === 'matchOver') {
    return null;
  }
  if (state.phase === 'chooseColor' && state.pendingColorChoice) {
    return state.pendingColorChoice.playerId;
  }
  if (state.phase === 'chooseSwapTarget' && state.pendingSwapPlayerId) {
    return state.pendingSwapPlayerId;
  }
  if (state.phase === 'challengeWindow' && state.pendingChallenge) {
    return state.pendingChallenge.challengerId;
  }
  return state.players[state.currentPlayerIndex]?.id ?? null;
}

function matchesLegalAction(legal: Action, candidate: Action): boolean {
  if (legal.type !== candidate.type || legal.playerId !== candidate.playerId) {
    return false;
  }
  switch (legal.type) {
    case 'playCard':
    case 'jumpIn':
      return candidate.type === legal.type && candidate.cardId === legal.cardId;
    case 'chooseColor':
      return candidate.type === 'chooseColor' && candidate.color === legal.color;
    case 'chooseSwapTarget':
    case 'catchUno':
      return candidate.type === legal.type && candidate.targetPlayerId === legal.targetPlayerId;
    default:
      return true;
  }
}

export class Room {
  readonly code: string;
  name: string;
  mode: Mode;
  settings: Settings;
  maxSeats: number;
  status: 'lobby' | 'playing' = 'lobby';
  hostId: string | null = null;

  private seats: SeatRecord[] = [];
  private chatHistory: ChatMessage[] = [];
  private gameState: GameState | null = null;
  private seq = 0;
  private turnDeadline: number | null = null;
  private nextRoundDeadline: number | null = null;
  private queue: Promise<void> = Promise.resolve();
  private destroyed = false;

  private readonly timers: TimerService;
  private readonly timing: RoomTimingOptions;
  private readonly broadcaster: RoomBroadcaster;
  private readonly onDestroy: (code: string) => void;
  private botDecision: BotDecisionFn | null;

  constructor(opts: {
    code: string;
    name?: string;
    mode?: Mode;
    maxSeats?: number;
    broadcaster: RoomBroadcaster;
    onDestroy: (code: string) => void;
    timers?: TimerService;
    timing?: Partial<RoomTimingOptions>;
    botDecision?: BotDecisionFn;
  }) {
    this.code = opts.code;
    this.name = sanitizeRoomName(opts.name ?? '');
    this.mode = opts.mode ?? 'classic';
    this.settings = resolveSettings(this.mode);
    this.maxSeats = Math.min(10, Math.max(2, opts.maxSeats ?? 6));
    this.broadcaster = opts.broadcaster;
    this.onDestroy = opts.onDestroy;
    this.timers = opts.timers ?? new TimerService();
    this.timing = { ...DEFAULT_TIMING, ...opts.timing };
    this.botDecision = opts.botDecision ?? null;
  }

  setBotDecision(fn: BotDecisionFn): void {
    this.botDecision = fn;
  }

  getGameState(): GameState | null {
    return this.gameState;
  }

  getSeq(): number {
    return this.seq;
  }

  getConnectedHumanCount(): number {
    return this.seats.filter((s) => !s.isBot && s.connected).length;
  }

  getSeatBySocket(socketId: string): SeatRecord | undefined {
    return this.seats.find((s) => s.socketId === socketId);
  }

  getSeatById(playerId: string): SeatRecord | undefined {
    return this.seats.find((s) => s.id === playerId);
  }

  getRoomStatePayload(includeChatHistory = false): RoomStatePayload {
    const seats: RoomSeatView[] = this.seats.map((s) => ({
      id: s.id,
      name: s.name,
      isBot: s.isBot,
      connected: s.connected,
      afk: s.afk,
      isHost: s.id === this.hostId,
    }));
    const payload: RoomStatePayload = {
      code: this.code,
      name: this.name,
      mode: this.mode,
      settings: { ...this.settings },
      maxSeats: this.maxSeats,
      botCount: this.seats.filter((s) => s.isBot).length,
      hostId: this.hostId,
      status: this.status,
      seats,
    };
    if (includeChatHistory) {
      payload.chatHistory = this.chatHistory.slice();
    }
    return payload;
  }

  private broadcastRoomState(): void {
    const payload = this.getRoomStatePayload(false);
    for (const s of this.seats) {
      if (!s.isBot && s.connected && s.socketId) {
        this.broadcaster.sendRoomState(s.socketId, payload);
      }
    }
  }

  private broadcastNotice(
    kind: PlayerNoticeKind,
    playerId: string,
    playerName: string,
    afkSummary?: { cardsPlayed: number; cardsDrawn: number },
  ): void {
    const notice: PlayerNotice = {
      kind,
      playerId,
      playerName,
      timestamp: this.timers.now(),
      ...(afkSummary ? { afkSummary } : {}),
    };
    for (const s of this.seats) {
      if (!s.isBot && s.connected && s.socketId) {
        this.broadcaster.sendPlayerNotice(s.socketId, notice);
      }
    }
  }

  private broadcastGameStateAndEvents(events: GameEvent[]): void {
    if (!this.gameState) return;
    const serverTime = this.timers.now();
    const eventsPayload: EventsPayload = { seq: this.seq, events };

    for (const s of this.seats) {
      if (!s.isBot && s.connected && s.socketId) {
        const view = viewFor(this.gameState, s.id);
        this.broadcaster.sendGameState(s.socketId, {
          seq: this.seq,
          serverTime,
          turnDeadline: this.turnDeadline,
          view,
        });
        if (events.length > 0) {
          this.broadcaster.sendEvents(s.socketId, eventsPayload);
        }
      }
    }
  }

  private updateCleanupTimer(): void {
    if (this.destroyed) return;
    if (this.getConnectedHumanCount() > 0) {
      this.timers.clear('cleanup');
      return;
    }
    const delay =
      this.status === 'lobby'
        ? this.timing.emptyLobbyCleanupMs
        : this.timing.noHumansCleanupMs;
    this.timers.set('cleanup', delay, () => {
      this.destroy();
    });
  }

  private pickBotName(): string {
    const taken = new Set(this.seats.map((s) => s.name.toLowerCase()));
    for (const name of BOT_NAMES) {
      if (!taken.has(name.toLowerCase())) {
        return name;
      }
    }
    let idx = 1;
    while (taken.has(`bot ${idx}`)) idx++;
    return `Bot ${idx}`;
  }

  addHuman(
    socketId: string,
    playerName: string,
    makeHost = false,
  ): AckResponse<{ code: string; playerId: string; playerToken: string }> {
    if (this.status === 'playing') {
      return fail('GAME_IN_PROGRESS', 'Game is already in progress');
    }

    const lower = playerName.toLowerCase();
    if (this.seats.some((s) => s.name.toLowerCase() === lower)) {
      return fail('NAME_TAKEN', `Name "${playerName}" is already taken in this room`);
    }

    if (this.seats.length >= this.maxSeats) {
      // Remove a bot to make space if one exists
      const botIdx = this.seats.findIndex((s) => s.isBot);
      if (botIdx === -1) {
        return fail('ROOM_FULL', 'Room is full');
      }
      this.seats.splice(botIdx, 1);
    }

    const id = generateId('p');
    const token = generateToken();
    const seat: SeatRecord = {
      id,
      name: playerName,
      isBot: false,
      connected: true,
      afk: false,
      token,
      socketId,
      consecutiveTimeouts: 0,
      lastChatAt: 0,
      lastReactionAt: 0,
      botMemory: createBotMemory(),
      botRng: crypto.randomInt(1, 0x7fffffff),
      lastBotReactionAt: 0,
      afkCardsPlayed: 0,
      afkCardsDrawn: 0,
    };

    this.seats.push(seat);
    if (makeHost || !this.hostId) {
      this.hostId = id;
    }

    this.updateCleanupTimer();
    this.broadcastRoomState();
    // Send full chat history to the newly joined player
    this.broadcaster.sendRoomState(socketId, this.getRoomStatePayload(true));
    this.broadcastNotice('joined', id, playerName);

    return ok({ code: this.code, playerId: id, playerToken: token });
  }

  resumeHuman(
    socketId: string,
    playerToken: string,
  ): AckResponse<{ code: string; playerId: string }> {
    const seat = this.seats.find((s) => !s.isBot && s.token === playerToken);
    if (!seat) {
      return fail('INVALID_TOKEN', 'Invalid player token for this room');
    }

    const oldSocketId = seat.socketId;
    if (oldSocketId && oldSocketId !== socketId) {
      this.broadcaster.disconnectSocket(oldSocketId);
    }

    seat.socketId = socketId;
    seat.connected = true;

    if (this.hostId === seat.id) {
      this.timers.clear('hostMigration');
    }

    this.updateCleanupTimer();
    this.broadcastRoomState();
    this.broadcaster.sendRoomState(socketId, this.getRoomStatePayload(true));
    this.broadcastNotice('reconnected', seat.id, seat.name);

    if (this.gameState) {
      this.broadcaster.sendGameState(socketId, {
        seq: this.seq,
        serverTime: this.timers.now(),
        turnDeadline: this.turnDeadline,
        view: viewFor(this.gameState, seat.id),
      });
      // If it was their turn and they were being treated as disconnected, re-arm timer
      if (getActiveActorId(this.gameState) === seat.id && !seat.afk) {
        this.scheduleNextTurnTimer();
      }
    }

    return ok({ code: this.code, playerId: seat.id });
  }

  handleDisconnect(socketId: string): void {
    const seat = this.getSeatBySocket(socketId);
    if (!seat) return;

    seat.connected = false;
    seat.socketId = null;

    this.broadcastNotice('disconnected', seat.id, seat.name);
    this.broadcastRoomState();

    if (this.hostId === seat.id) {
      this.timers.set('hostMigration', this.timing.hostMigrationDelayMs, () => {
        if (!seat.connected && this.hostId === seat.id) {
          this.migrateHost();
        }
      });
    }

    // If it's currently this player's turn, treat as AFK immediately
    if (this.gameState && getActiveActorId(this.gameState) === seat.id) {
      this.scheduleNextTurnTimer();
    }

    this.updateCleanupTimer();
  }

  leaveRoom(socketId: string): AckResponse {
    const seatIdx = this.seats.findIndex((s) => s.socketId === socketId);
    if (seatIdx === -1) {
      return fail('NOT_IN_ROOM', 'You are not in this room');
    }

    const seat = this.seats[seatIdx]!;
    if (this.status === 'lobby') {
      this.seats.splice(seatIdx, 1);
    } else {
      // Mid-game leave: keep seat as disconnected so engine state stays intact
      seat.connected = false;
      seat.socketId = null;
      seat.afk = true;
    }

    this.broadcastNotice('left', seat.id, seat.name);

    if (this.hostId === seat.id) {
      this.timers.clear('hostMigration');
      this.migrateHost();
    }

    this.broadcastRoomState();
    if (this.gameState && getActiveActorId(this.gameState) === seat.id) {
      this.scheduleNextTurnTimer();
    }
    this.updateCleanupTimer();
    return ok();
  }

  private migrateHost(): void {
    const nextHost = this.seats.find((s) => !s.isBot && s.connected && s.id !== this.hostId);
    this.hostId = nextHost ? nextHost.id : null;
    if (nextHost) {
      this.broadcastNotice('hostChanged', nextHost.id, nextHost.name);
    }
    this.broadcastRoomState();
  }

  private requireHost(socketId: string): SeatRecord | AckError {
    const seat = this.getSeatBySocket(socketId);
    if (!seat) return fail('NOT_IN_ROOM', 'You are not in this room');
    if (this.hostId !== seat.id) return fail('NOT_HOST', 'Only the host can perform this action');
    return seat;
  }

  renameRoom(socketId: string, roomName: string): AckResponse {
    const host = this.requireHost(socketId);
    if ('ok' in host) return host;
    this.name = sanitizeRoomName(roomName);
    this.broadcastRoomState();
    return ok();
  }

  setMode(socketId: string, mode: Mode): AckResponse {
    const host = this.requireHost(socketId);
    if ('ok' in host) return host;
    if (this.status !== 'lobby') {
      return fail('GAME_IN_PROGRESS', 'Cannot change mode while a game is in progress');
    }
    this.mode = mode;
    this.settings = resolveSettings(mode);
    this.broadcastRoomState();
    return ok();
  }

  updateSettings(
    socketId: string,
    partial?: Partial<Settings>,
    maxSeats?: number,
  ): AckResponse {
    const host = this.requireHost(socketId);
    if ('ok' in host) return host;
    if (this.status !== 'lobby') {
      return fail('GAME_IN_PROGRESS', 'Settings can only be updated in the lobby');
    }

    if (partial) {
      if (this.mode === 'nomercy') {
        if (partial.drawUntilPlayable === false) {
          return fail('INVALID_SETTINGS', 'No Mercy requires drawUntilPlayable to be true');
        }
        if (partial.sevenZero === false) {
          return fail('INVALID_SETTINGS', 'No Mercy requires sevenZero to be true');
        }
        if (partial.mercyLimit !== undefined && partial.mercyLimit <= 0) {
          return fail('INVALID_SETTINGS', 'No Mercy requires mercyLimit to be positive');
        }
      }
      this.settings = resolveSettings(this.mode, { ...this.settings, ...partial });
    }

    if (maxSeats !== undefined) {
      const humanCount = this.seats.filter((s) => !s.isBot).length;
      if (maxSeats < humanCount) {
        return fail('INVALID_SETTINGS', 'maxSeats cannot be less than current human players');
      }
      this.maxSeats = maxSeats;
      // Trim excess bots if maxSeats shrank
      while (this.seats.length > this.maxSeats) {
        const botIdx = this.seats.findIndex((s) => s.isBot);
        if (botIdx === -1) break;
        this.seats.splice(botIdx, 1);
      }
    }

    this.broadcastRoomState();
    return ok();
  }

  setBots(socketId: string, count: number): AckResponse {
    const host = this.requireHost(socketId);
    if ('ok' in host) return host;
    if (this.status !== 'lobby') {
      return fail('GAME_IN_PROGRESS', 'Cannot change bots while a game is in progress');
    }

    const humanCount = this.seats.filter((s) => !s.isBot).length;
    const maxBots = Math.max(0, this.maxSeats - humanCount);
    const targetBots = Math.min(Math.max(0, count), maxBots);

    // Remove existing bots
    this.seats = this.seats.filter((s) => !s.isBot);
    for (let i = 0; i < targetBots; i++) {
      this.seats.push({
        id: generateId('bot'),
        name: this.pickBotName(),
        isBot: true,
        connected: true,
        afk: false,
        token: null,
        socketId: null,
        consecutiveTimeouts: 0,
        lastChatAt: 0,
        lastReactionAt: 0,
        botMemory: createBotMemory(),
        botRng: crypto.randomInt(1, 0x7fffffff),
        lastBotReactionAt: 0,
        afkCardsPlayed: 0,
        afkCardsDrawn: 0,
      });
    }

    this.broadcastRoomState();
    return ok();
  }

  kickPlayer(socketId: string, targetPlayerId: string): AckResponse {
    const host = this.requireHost(socketId);
    if ('ok' in host) return host;
    if (targetPlayerId === host.id) {
      return fail('INVALID_TARGET', 'Host cannot kick themselves');
    }

    const idx = this.seats.findIndex((s) => s.id === targetPlayerId);
    if (idx === -1) {
      return fail('INVALID_TARGET', 'Player not found in room');
    }

    const target = this.seats[idx]!;
    if (target.socketId) {
      this.broadcaster.sendKicked(target.socketId, 'You were kicked by the host');
      this.broadcaster.disconnectSocket(target.socketId);
    }

    if (this.status === 'lobby') {
      this.seats.splice(idx, 1);
    } else {
      target.connected = false;
      target.socketId = null;
      target.afk = true;
      target.token = null;
    }

    this.broadcastNotice('kicked', target.id, target.name);
    this.broadcastRoomState();
    if (this.gameState && getActiveActorId(this.gameState) === target.id) {
      this.scheduleNextTurnTimer();
    }
    return ok();
  }

  startGame(socketId: string, seed?: number): AckResponse {
    const host = this.requireHost(socketId);
    if ('ok' in host) return host;
    if (this.status !== 'lobby') {
      return fail('GAME_IN_PROGRESS', 'Game already started');
    }
    if (this.seats.length < 2) {
      return fail('NOT_ENOUGH_PLAYERS', 'At least 2 players (including bots) are required');
    }

    const actualSeed = seed ?? crypto.randomInt(1, 0x7fffffff);
    this.gameState = createGame(
      this.mode,
      this.seats.map((s) => ({
        id: s.id,
        name: s.name,
        isBot: s.isBot,
        afk: s.afk,
        connected: s.connected,
      })),
      this.settings,
      actualSeed,
    );
    this.status = 'playing';
    this.seq = 1;
    this.turnDeadline = null;
    this.nextRoundDeadline = null;

    this.scheduleNextTurnTimer();
    this.broadcastRoomState();
    this.broadcastGameStateAndEvents([]);
    return ok();
  }

  enqueueAction(socketId: string, intent: ClientActionIntent): Promise<AckResponse> {
    let resolveAck!: (res: AckResponse) => void;
    const p = new Promise<AckResponse>((resolve) => {
      resolveAck = resolve;
    });

    this.queue = this.queue.then(() => {
      resolveAck(this.handleHumanActionSync(socketId, intent));
    });

    return p;
  }

  private handleHumanActionSync(socketId: string, intent: ClientActionIntent): AckResponse {
    const seat = this.getSeatBySocket(socketId);
    if (!seat) return fail('NOT_IN_ROOM', 'You are not in this room');
    if (!this.gameState || this.status !== 'playing') {
      return fail('ILLEGAL_ACTION', 'No active game');
    }

    const action = toEngineAction(seat.id, intent);
    const legal = getLegalActions(this.gameState, seat.id);
    if (!legal.some((a) => matchesLegalAction(a, action))) {
      const activeId = getActiveActorId(this.gameState);
      if (activeId && activeId !== seat.id && action.type !== 'jumpIn' && action.type !== 'catchUno' && action.type !== 'callUno') {
        return fail('NOT_YOUR_TURN', 'It is not your turn');
      }
      return fail('ILLEGAL_ACTION', 'Action is not legal in the current state');
    }

    // Manual action clears AFK and consecutive timeout counter
    seat.consecutiveTimeouts = 0;
    if (seat.afk) {
      seat.afk = false;
      const summary =
        seat.afkCardsPlayed > 0 || seat.afkCardsDrawn > 0
          ? { cardsPlayed: seat.afkCardsPlayed, cardsDrawn: seat.afkCardsDrawn }
          : undefined;
      seat.afkCardsPlayed = 0;
      seat.afkCardsDrawn = 0;
      this.broadcastNotice('afkOff', seat.id, seat.name, summary);
      this.broadcastRoomState();
    }

    return this.applyEngineAction(action);
  }

  private applyEngineAction(action: Action): AckResponse {
    if (!this.gameState || this.destroyed) {
      return fail('ILLEGAL_ACTION', 'No active game');
    }

    const res = applyAction(this.gameState, action);
    if (!res.ok) {
      return fail(res.code === 'NOT_YOUR_TURN' ? 'NOT_YOUR_TURN' : 'ILLEGAL_ACTION', res.message);
    }

    this.gameState = res.state;
    this.seq++;
    this.timers.clear('turn');
    this.turnDeadline = null;

    // Update every bot's memory from the public events stream
    if (res.events.length > 0) {
      for (const s of this.seats) {
        s.botMemory = updateBotMemory(s.botMemory, res.events, {
          currentColor: this.gameState.currentColor,
        });
      }
      this.maybeTriggerBotReaction(res.events);
    }

    if (this.gameState.phase === 'roundOver') {
      this.handleRoundOver();
    } else if (this.gameState.phase === 'matchOver') {
      this.handleMatchOver();
    } else {
      this.scheduleNextTurnTimer();
    }

    this.broadcastGameStateAndEvents(res.events);
    return ok();
  }

  private scheduleNextTurnTimer(): void {
    this.timers.clear('turn');
    this.turnDeadline = null;
    if (!this.gameState || this.destroyed) return;

    const actorId = getActiveActorId(this.gameState);
    if (!actorId) return;

    const seat = this.getSeatById(actorId);
    if (!seat) return;

    if (seat.isBot) {
      let delay: number;
      if (this.timing.botMaxDelayMs <= 200) {
        // Fast test/sim timing override
        const span = Math.max(0, this.timing.botMaxDelayMs - this.timing.botMinDelayMs);
        delay = this.timing.botMinDelayMs + (span > 0 ? crypto.randomInt(0, span + 1) : 0);
      } else {
        const obs = buildBotObservation(viewFor(this.gameState, seat.id));
        const d = computeBotDelayMs(obs, this.settings.botDifficulty, seat.botRng);
        seat.botRng = d.rngState;
        delay = d.delayMs;
      }
      this.timers.set('turn', delay, () => {
        this.queue = this.queue.then(() => {
          this.runAutoPlayFor(actorId, false);
        });
      });
      return;
    }

    if (seat.afk || !seat.connected) {
      this.timers.set('turn', this.timing.afkDelayMs, () => {
        this.queue = this.queue.then(() => {
          this.runAutoPlayFor(actorId, false);
        });
      });
      return;
    }

    if (this.settings.turnTimerSeconds > 0) {
      const delayMs = this.settings.turnTimerSeconds * 1000;
      this.turnDeadline = this.timers.set('turn', delayMs, () => {
        this.queue = this.queue.then(() => {
          this.runAutoPlayFor(actorId, true);
        });
      });
    }
  }

  private runAutoPlayFor(actorId: string, isTimeout: boolean): void {
    if (!this.gameState || this.destroyed) return;
    if (getActiveActorId(this.gameState) !== actorId) return;

    const seat = this.getSeatById(actorId);
    if (seat && isTimeout && !seat.isBot) {
      seat.consecutiveTimeouts++;
      if (seat.consecutiveTimeouts >= 2 && !seat.afk) {
        seat.afk = true;
        this.broadcastNotice('autoAfk', seat.id, seat.name);
        this.broadcastRoomState();
      }
    }

    let choice: Action | null = null;
    if (seat?.isBot) {
      if (this.botDecision) {
        choice = this.botDecision(this.gameState, actorId);
      } else {
        const obs = buildBotObservation(viewFor(this.gameState, actorId));
        const dec = chooseBotAction(obs, seat.botMemory, this.settings.botDifficulty, seat.botRng);
        seat.botMemory = dec.memory;
        seat.botRng = dec.rngState;
        choice = dec.action;
      }
    } else if (seat) {
      const obs = buildBotObservation(viewFor(this.gameState, actorId));
      const dec = chooseAfkAction(obs, seat.botMemory, seat.botRng);
      seat.botMemory = dec.memory;
      seat.botRng = dec.rngState;
      choice = dec.action;
      if (choice?.type === 'playCard' || choice?.type === 'jumpIn') {
        seat.afkCardsPlayed++;
      } else if (choice?.type === 'drawCard') {
        seat.afkCardsDrawn++;
      }
    }

    if (choice) {
      this.applyEngineAction(choice);
    }
  }

  private maybeTriggerBotReaction(events: GameEvent[]): void {
    if (!this.settings.botReactions) return;
    const now = this.timers.now();
    let reactionId: ReactionId | null = null;
    for (const ev of events) {
      if (ev.type === 'matchOver') reactionId = 'gg';
      else if (ev.type === 'cardsDrawn' && ev.count >= 4) reactionId = 'skull';
      else if (ev.type === 'unoCalled') reactionId = 'eyes';
    }
    if (!reactionId) return;

    const eligible = this.seats.find(
      (s) => s.isBot && now - s.lastBotReactionAt >= 20_000,
    );
    if (!eligible) return;

    eligible.lastBotReactionAt = now;
    const payload: ReactionBroadcast = {
      playerId: eligible.id,
      playerName: eligible.name,
      reactionId,
      timestamp: now,
    };
    for (const s of this.seats) {
      if (!s.isBot && s.connected && s.socketId) {
        this.broadcaster.sendReaction(s.socketId, payload);
      }
    }
  }

  private handleRoundOver(): void {
    if (!this.gameState) return;
    this.nextRoundDeadline = this.timers.set(
      'nextRound',
      this.timing.roundAutoAdvanceMs,
      () => {
        this.queue = this.queue.then(() => {
          this.advanceToNextRound();
        });
      },
    );

    const lastRound = this.gameState.roundHistory[this.gameState.roundHistory.length - 1];
    const payload: RoundOverPayload = {
      seq: this.seq,
      round: this.gameState.roundNumber,
      winnerId: this.gameState.roundWinnerId ?? '',
      pointsAwarded: lastRound?.pointsAwarded ?? 0,
      scores: { ...this.gameState.scores },
      roundHistory: this.gameState.roundHistory.slice(),
      nextRoundDeadline: this.nextRoundDeadline,
    };

    for (const s of this.seats) {
      if (!s.isBot && s.connected && s.socketId) {
        this.broadcaster.sendRoundOver(s.socketId, payload);
      }
    }
  }

  private handleMatchOver(): void {
    if (!this.gameState) return;
    this.timers.clear('nextRound');
    this.nextRoundDeadline = null;

    const payload: MatchOverPayload = {
      seq: this.seq,
      winnerId: this.gameState.matchWinnerId ?? '',
      scores: { ...this.gameState.scores },
      roundHistory: this.gameState.roundHistory.slice(),
    };

    for (const s of this.seats) {
      if (!s.isBot && s.connected && s.socketId) {
        this.broadcaster.sendMatchOver(s.socketId, payload);
      }
    }
  }

  private advanceToNextRound(): void {
    if (!this.gameState || this.gameState.phase !== 'roundOver' || this.destroyed) return;
    this.timers.clear('nextRound');
    this.nextRoundDeadline = null;

    this.gameState = startNextRound(this.gameState);
    this.seq++;
    this.scheduleNextTurnTimer();
    this.broadcastGameStateAndEvents([]);
  }

  nextRound(socketId: string): AckResponse {
    const host = this.requireHost(socketId);
    if ('ok' in host) return host;
    if (!this.gameState || this.gameState.phase !== 'roundOver') {
      return fail('ILLEGAL_ACTION', 'Not currently between rounds');
    }
    this.advanceToNextRound();
    return ok();
  }

  rematch(socketId: string): AckResponse {
    const host = this.requireHost(socketId);
    if ('ok' in host) return host;
    if (!this.gameState || this.gameState.phase !== 'matchOver') {
      return fail('ILLEGAL_ACTION', 'Match is not over');
    }

    this.timers.clear('turn');
    this.timers.clear('nextRound');
    this.gameState = null;
    this.status = 'lobby';
    this.turnDeadline = null;
    this.nextRoundDeadline = null;
    // Remove disconnected humans who left mid-game
    this.seats = this.seats.filter((s) => s.isBot || s.connected);
    for (const s of this.seats) {
      s.afk = false;
      s.consecutiveTimeouts = 0;
    }

    this.broadcastRoomState();
    this.updateCleanupTimer();
    return ok();
  }

  setAfk(socketId: string, afk: boolean): AckResponse {
    const seat = this.getSeatBySocket(socketId);
    if (!seat) return fail('NOT_IN_ROOM', 'You are not in this room');
    seat.afk = afk;
    let summary: { cardsPlayed: number; cardsDrawn: number } | undefined;
    if (!afk) {
      seat.consecutiveTimeouts = 0;
      if (seat.afkCardsPlayed > 0 || seat.afkCardsDrawn > 0) {
        summary = { cardsPlayed: seat.afkCardsPlayed, cardsDrawn: seat.afkCardsDrawn };
      }
      seat.afkCardsPlayed = 0;
      seat.afkCardsDrawn = 0;
    }
    if (this.gameState) {
      this.gameState = {
        ...this.gameState,
        players: this.gameState.players.map((p) =>
          p.id === seat.id ? { ...p, afk } : p,
        ),
      };
      this.seq++;
      this.broadcastGameStateAndEvents([]);
    }
    this.broadcastNotice(afk ? 'afkOn' : 'afkOff', seat.id, seat.name, summary);
    this.broadcastRoomState();

    if (this.gameState && getActiveActorId(this.gameState) === seat.id) {
      this.scheduleNextTurnTimer();
    }
    return ok();
  }

  sendChat(socketId: string, text: string): AckResponse {
    const seat = this.getSeatBySocket(socketId);
    if (!seat) return fail('NOT_IN_ROOM', 'You are not in this room');

    const now = this.timers.now();
    if (now - seat.lastChatAt < this.timing.chatRateLimitMs) {
      return fail('RATE_LIMITED', 'Chat rate limit exceeded');
    }
    seat.lastChatAt = now;

    const msg: ChatMessage = {
      id: generateId('msg'),
      playerId: seat.id,
      playerName: seat.name,
      text,
      timestamp: now,
    };
    this.chatHistory.push(msg);
    if (this.chatHistory.length > 50) {
      this.chatHistory.shift();
    }

    for (const s of this.seats) {
      if (!s.isBot && s.connected && s.socketId) {
        this.broadcaster.sendChatMessage(s.socketId, msg);
      }
    }
    return ok();
  }

  sendReaction(socketId: string, reactionId: ReactionId): AckResponse {
    const seat = this.getSeatBySocket(socketId);
    if (!seat) return fail('NOT_IN_ROOM', 'You are not in this room');

    const now = this.timers.now();
    if (now - seat.lastReactionAt < this.timing.reactionRateLimitMs) {
      return fail('RATE_LIMITED', 'Reaction rate limit exceeded');
    }
    seat.lastReactionAt = now;

    const payload: ReactionBroadcast = {
      playerId: seat.id,
      playerName: seat.name,
      reactionId,
      timestamp: now,
    };

    for (const s of this.seats) {
      if (!s.isBot && s.connected && s.socketId) {
        this.broadcaster.sendReaction(s.socketId, payload);
      }
    }
    return ok();
  }

  requestSync(socketId: string): AckResponse {
    const seat = this.getSeatBySocket(socketId);
    if (!seat) return fail('NOT_IN_ROOM', 'You are not in this room');

    this.broadcaster.sendRoomState(socketId, this.getRoomStatePayload(true));
    if (this.gameState) {
      this.broadcaster.sendGameState(socketId, {
        seq: this.seq,
        serverTime: this.timers.now(),
        turnDeadline: this.turnDeadline,
        view: viewFor(this.gameState, seat.id),
      });
    }
    return ok();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.timers.clearAll();
    this.onDestroy(this.code);
  }
}
