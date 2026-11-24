import { createServer, Server as HttpServer } from 'node:http';
import { AddressInfo } from 'node:net';
import cors from 'cors';
import express from 'express';
import pino, { Logger } from 'pino';
import { Server, Socket } from 'socket.io';
import {
  AckResponse,
  ChatPayloadSchema,
  ClientToServerEvents,
  CreateRoomPayloadSchema,
  EmptyPayloadSchema,
  EngineActionPayloadSchema,
  JoinRoomPayloadSchema,
  KickPlayerPayloadSchema,
  LeaveRoomPayloadSchema,
  ReactionPayloadSchema,
  RenameRoomPayloadSchema,
  ResumePayloadSchema,
  ServerToClientEvents,
  SetAfkPayloadSchema,
  SetBotsPayloadSchema,
  SetModePayloadSchema,
  UpdateSettingsPayloadSchema,
} from '@uno-archive/shared';
import { loadConfig, ServerConfig } from './config.js';
import { BotDecisionFn, RoomBroadcaster, RoomTimingOptions } from './Room.js';
import { RoomManager } from './RoomManager.js';

const KNOWN_EVENTS = new Set<string>([
  'createRoom',
  'joinRoom',
  'resume',
  'leaveRoom',
  'updateSettings',
  'setMode',
  'renameRoom',
  'setBots',
  'kickPlayer',
  'startGame',
  'action',
  'setAfk',
  'nextRound',
  'rematch',
  'chat',
  'reaction',
  'requestSync',
]);

interface RateState {
  tokens: number;
  lastRefill: number;
  violations: number;
}

const RATE_CAPACITY = 20;
const RATE_REFILL_PER_MS = 20 / 1000;
const MAX_RATE_VIOLATIONS = 5;

export interface UnoServerOptions {
  config?: Partial<ServerConfig>;
  timing?: Partial<RoomTimingOptions>;
  botDecision?: BotDecisionFn;
  logger?: Logger;
}

export class UnoServer {
  readonly config: ServerConfig;
  readonly logger: Logger;
  readonly app: express.Express;
  readonly httpServer: HttpServer;
  readonly io: Server<ClientToServerEvents, ServerToClientEvents>;
  readonly rooms: RoomManager;
  private readonly startedAt = Date.now();

  constructor(opts: UnoServerOptions = {}) {
    this.config = { ...loadConfig(), ...opts.config };
    this.logger = opts.logger ?? pino({ level: this.config.logLevel });

    this.app = express();
    this.app.use(
      cors({
        origin: (origin, cb) => {
          if (!origin || this.config.clientOrigins.includes(origin) || this.config.clientOrigins.includes('*')) {
            cb(null, true);
          } else {
            cb(new Error('CORS origin not allowed'));
          }
        },
      }),
    );

    this.app.get('/health', (_req, res) => {
      res.json({
        ok: true,
        uptime: Math.floor((Date.now() - this.startedAt) / 1000),
        rooms: this.rooms.getRoomCount(),
      });
    });

    this.httpServer = createServer(this.app);
    this.io = new Server<ClientToServerEvents, ServerToClientEvents>(this.httpServer, {
      maxHttpBufferSize: 16 * 1024, // 16 KB cap
      cors: {
        origin: this.config.clientOrigins.includes('*') ? '*' : this.config.clientOrigins,
        methods: ['GET', 'POST'],
      },
    });

    const broadcaster: RoomBroadcaster = {
      sendRoomState: (sid, payload) => this.io.to(sid).emit('roomState', payload),
      sendGameState: (sid, payload) => this.io.to(sid).emit('gameState', payload),
      sendEvents: (sid, payload) => this.io.to(sid).emit('events', payload),
      sendChatMessage: (sid, payload) => this.io.to(sid).emit('chatMessage', payload),
      sendReaction: (sid, payload) => this.io.to(sid).emit('reaction', payload),
      sendPlayerNotice: (sid, payload) => this.io.to(sid).emit('playerNotice', payload),
      sendRoundOver: (sid, payload) => this.io.to(sid).emit('roundOver', payload),
      sendMatchOver: (sid, payload) => this.io.to(sid).emit('matchOver', payload),
      sendKicked: (sid, reason) => this.io.to(sid).emit('kicked', { reason }),
      disconnectSocket: (sid) => {
        const sock = this.io.sockets.sockets.get(sid);
        if (sock) sock.disconnect(true);
      },
    };

    this.rooms = new RoomManager({
      maxRooms: this.config.maxRooms,
      broadcaster,
      timing: opts.timing,
      botDecision: opts.botDecision,
    });

    this.io.on('connection', (socket) => this.attachSocket(socket));
  }

  private attachSocket(socket: Socket<ClientToServerEvents, ServerToClientEvents>): void {
    const rate: RateState = {
      tokens: RATE_CAPACITY,
      lastRefill: Date.now(),
      violations: 0,
    };

    const checkRate = (): boolean => {
      const now = Date.now();
      const elapsed = now - rate.lastRefill;
      rate.tokens = Math.min(RATE_CAPACITY, rate.tokens + elapsed * RATE_REFILL_PER_MS);
      rate.lastRefill = now;
      if (rate.tokens >= 1) {
        rate.tokens -= 1;
        return true;
      }
      rate.violations += 1;
      if (rate.violations >= MAX_RATE_VIOLATIONS) {
        this.logger.warn({ socketId: socket.id }, 'Disconnecting socket for repeated rate-limit violations');
        socket.disconnect(true);
      }
      return false;
    };

    // Reject unknown events
    socket.onAny((eventName: string, ...args: unknown[]) => {
      if (!KNOWN_EVENTS.has(eventName)) {
        const maybeAck = args[args.length - 1];
        if (typeof maybeAck === 'function') {
          (maybeAck as (res: AckResponse) => void)({
            ok: false,
            code: 'BAD_PAYLOAD',
            message: `Unknown event: ${eventName}`,
          });
        }
      }
    });

    const wrap = <T, R extends Record<string, unknown> = Record<string, never>>(
      eventName: string,
      schema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { message: string }[] } } },
      handler: (data: T) => AckResponse<R> | Promise<AckResponse<R>>,
    ) => {
      return async (rawPayload: unknown, ack?: unknown) => {
        const reply = (res: AckResponse<R> | AckResponse) => {
          if (typeof ack === 'function') {
            (ack as (r: AckResponse<R> | AckResponse) => void)(res);
          }
        };

        if (!checkRate()) {
          reply({ ok: false, code: 'RATE_LIMITED', message: 'Too many requests' });
          return;
        }

        const parsed = schema.safeParse(rawPayload);
        if (!parsed.success) {
          const msg = parsed.error.issues[0]?.message ?? 'Invalid payload';
          reply({ ok: false, code: 'BAD_PAYLOAD', message: msg });
          return;
        }

        try {
          const result = await handler(parsed.data);
          reply(result);
        } catch (err) {
          this.logger.error({ err, eventName, socketId: socket.id }, 'Unhandled socket handler error');
          reply({ ok: false, code: 'INTERNAL_ERROR', message: 'Internal server error' });
        }
      };
    };

    socket.on(
      'createRoom',
      wrap('createRoom', CreateRoomPayloadSchema, (data) =>
        this.rooms.createRoom(socket.id, data),
      ),
    );

    socket.on(
      'joinRoom',
      wrap('joinRoom', JoinRoomPayloadSchema, (data) =>
        this.rooms.joinRoom(socket.id, data.code, data.playerName),
      ),
    );

    socket.on(
      'resume',
      wrap('resume', ResumePayloadSchema, (data) =>
        this.rooms.resume(socket.id, data.code, data.playerToken),
      ),
    );

    socket.on(
      'leaveRoom',
      wrap('leaveRoom', LeaveRoomPayloadSchema, () => this.rooms.leaveRoom(socket.id)),
    );

    socket.on(
      'updateSettings',
      wrap('updateSettings', UpdateSettingsPayloadSchema, (data) => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.updateSettings(socket.id, data.settings, data.maxSeats);
      }),
    );

    socket.on(
      'setMode',
      wrap('setMode', SetModePayloadSchema, (data) => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.setMode(socket.id, data.mode);
      }),
    );

    socket.on(
      'renameRoom',
      wrap('renameRoom', RenameRoomPayloadSchema, (data) => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.renameRoom(socket.id, data.roomName);
      }),
    );

    socket.on(
      'setBots',
      wrap('setBots', SetBotsPayloadSchema, (data) => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.setBots(socket.id, data.count);
      }),
    );

    socket.on(
      'kickPlayer',
      wrap('kickPlayer', KickPlayerPayloadSchema, (data) => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.kickPlayer(socket.id, data.playerId);
      }),
    );

    socket.on(
      'startGame',
      wrap('startGame', EmptyPayloadSchema, () => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.startGame(socket.id);
      }),
    );

    socket.on(
      'action',
      wrap('action', EngineActionPayloadSchema, (data) => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.enqueueAction(socket.id, data);
      }),
    );

    socket.on(
      'setAfk',
      wrap('setAfk', SetAfkPayloadSchema, (data) => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.setAfk(socket.id, data.afk);
      }),
    );

    socket.on(
      'nextRound',
      wrap('nextRound', EmptyPayloadSchema, () => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.nextRound(socket.id);
      }),
    );

    socket.on(
      'rematch',
      wrap('rematch', EmptyPayloadSchema, () => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.rematch(socket.id);
      }),
    );

    socket.on(
      'chat',
      wrap('chat', ChatPayloadSchema, (data) => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.sendChat(socket.id, data.text);
      }),
    );

    socket.on(
      'reaction',
      wrap('reaction', ReactionPayloadSchema, (data) => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.sendReaction(socket.id, data.reactionId);
      }),
    );

    socket.on(
      'requestSync',
      wrap('requestSync', EmptyPayloadSchema, () => {
        const room = this.rooms.getRoomBySocket(socket.id);
        if (!room) return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
        return room.requestSync(socket.id);
      }),
    );

    socket.on('disconnect', () => {
      this.rooms.handleDisconnect(socket.id);
    });
  }

  async start(): Promise<number> {
    return new Promise((resolve) => {
      this.httpServer.listen(this.config.port, () => {
        const addr = this.httpServer.address() as AddressInfo | null;
        const boundPort = addr?.port ?? this.config.port;
        this.logger.info({ port: boundPort }, 'UNO Archive server listening');
        resolve(boundPort);
      });
    });
  }

  async close(): Promise<void> {
    this.rooms.destroyAll();
    await new Promise<void>((resolve) => {
      this.io.close(() => resolve());
    });
    if (this.httpServer.listening) {
      await new Promise<void>((resolve) => {
        this.httpServer.close(() => resolve());
      });
    }
  }
}
