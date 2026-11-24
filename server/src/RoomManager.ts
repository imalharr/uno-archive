import crypto from 'node:crypto';
import { AckResponse, Mode } from '@uno-archive/shared';
import { BotDecisionFn, Room, RoomBroadcaster, RoomTimingOptions } from './Room.js';
import { TimerService } from './TimerService.js';

// Unambiguous 5-character alphabet (no 0, O, 1, I, L)
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly socketToRoom = new Map<string, string>();
  private readonly maxRooms: number;
  private readonly broadcaster: RoomBroadcaster;
  private readonly timing?: Partial<RoomTimingOptions>;
  private readonly botDecision?: BotDecisionFn;

  constructor(opts: {
    maxRooms: number;
    broadcaster: RoomBroadcaster;
    timing?: Partial<RoomTimingOptions>;
    botDecision?: BotDecisionFn;
  }) {
    this.maxRooms = opts.maxRooms;
    this.broadcaster = opts.broadcaster;
    this.timing = opts.timing;
    this.botDecision = opts.botDecision;
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  getRoom(code: string): Room | undefined {
    return this.rooms.get(code.trim().toUpperCase());
  }

  getRoomBySocket(socketId: string): Room | undefined {
    const code = this.socketToRoom.get(socketId);
    if (!code) return undefined;
    return this.rooms.get(code);
  }

  private generateUniqueCode(): string {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < 5; i++) {
        code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)]!;
      }
      if (!this.rooms.has(code)) {
        return code;
      }
    }
    throw new Error('Failed to generate unique room code');
  }

  createRoom(
    socketId: string,
    opts: { playerName: string; roomName?: string; mode?: Mode; maxSeats?: number },
    timers?: TimerService,
  ): AckResponse<{ code: string; playerId: string; playerToken: string }> {
    if (this.rooms.size >= this.maxRooms) {
      return { ok: false, code: 'SERVER_FULL', message: 'Server room capacity reached' };
    }

    // Leave any existing room first
    if (this.socketToRoom.has(socketId)) {
      this.leaveRoom(socketId);
    }

    const code = this.generateUniqueCode();
    const room = new Room({
      code,
      name: opts.roomName,
      mode: opts.mode,
      maxSeats: opts.maxSeats,
      broadcaster: this.broadcaster,
      onDestroy: (destroyedCode) => {
        this.rooms.delete(destroyedCode);
        for (const [sid, rCode] of this.socketToRoom.entries()) {
          if (rCode === destroyedCode) {
            this.socketToRoom.delete(sid);
          }
        }
      },
      timers,
      timing: this.timing,
      botDecision: this.botDecision,
    });

    this.rooms.set(code, room);
    this.socketToRoom.set(socketId, code);
    const res = room.addHuman(socketId, opts.playerName, true);
    if (!res.ok) {
      room.destroy();
      this.socketToRoom.delete(socketId);
    }
    return res;
  }

  joinRoom(
    socketId: string,
    code: string,
    playerName: string,
  ): AckResponse<{ code: string; playerId: string; playerToken: string }> {
    const normalized = code.trim().toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) {
      return { ok: false, code: 'ROOM_NOT_FOUND', message: `Room ${normalized} not found` };
    }

    if (this.socketToRoom.has(socketId)) {
      this.leaveRoom(socketId);
    }

    const res = room.addHuman(socketId, playerName, false);
    if (res.ok) {
      this.socketToRoom.set(socketId, normalized);
    }
    return res;
  }

  resume(
    socketId: string,
    code: string,
    playerToken: string,
  ): AckResponse<{ code: string; playerId: string }> {
    const normalized = code.trim().toUpperCase();
    const room = this.rooms.get(normalized);
    if (!room) {
      return { ok: false, code: 'ROOM_NOT_FOUND', message: `Room ${normalized} not found` };
    }

    const res = room.resumeHuman(socketId, playerToken);
    if (res.ok) {
      this.socketToRoom.set(socketId, normalized);
    }
    return res;
  }

  leaveRoom(socketId: string): AckResponse {
    const room = this.getRoomBySocket(socketId);
    if (!room) {
      return { ok: false, code: 'NOT_IN_ROOM', message: 'You are not in a room' };
    }
    this.socketToRoom.delete(socketId);
    return room.leaveRoom(socketId);
  }

  handleDisconnect(socketId: string): void {
    const room = this.getRoomBySocket(socketId);
    this.socketToRoom.delete(socketId);
    if (room) {
      room.handleDisconnect(socketId);
    }
  }

  destroyAll(): void {
    for (const room of Array.from(this.rooms.values())) {
      room.destroy();
    }
    this.rooms.clear();
    this.socketToRoom.clear();
  }
}
