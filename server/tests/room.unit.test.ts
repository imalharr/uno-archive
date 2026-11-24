import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlayerNotice, RoomStatePayload } from '@uno-archive/shared';
import { getActiveActorId, RoomBroadcaster } from '../src/Room.js';
import { RoomManager } from '../src/RoomManager.js';

function createMockBroadcaster() {
  const notices: PlayerNotice[] = [];
  const roomStates: RoomStatePayload[] = [];
  const kicked: { socketId: string; reason: string }[] = [];
  const disconnected: string[] = [];

  const broadcaster: RoomBroadcaster = {
    sendRoomState: (_sid, payload) => roomStates.push(payload),
    sendGameState: () => {},
    sendEvents: () => {},
    sendChatMessage: () => {},
    sendReaction: () => {},
    sendPlayerNotice: (_sid, payload) => notices.push(payload),
    sendRoundOver: () => {},
    sendMatchOver: () => {},
    sendKicked: (sid, reason) => kicked.push({ socketId: sid, reason }),
    disconnectSocket: (sid) => disconnected.push(sid),
  };

  return { broadcaster, notices, roomStates, kicked, disconnected };
}

describe('Room & RoomManager unit tests', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('handles create, join, case-insensitive code, name taken, full room, and MAX_ROOMS', () => {
    const { broadcaster } = createMockBroadcaster();
    const mgr = new RoomManager({ maxRooms: 2, broadcaster });

    const r1 = mgr.createRoom('s1', { playerName: 'Malhar', roomName: 'Dungeon', maxSeats: 2 });
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;

    // Wrong code
    const bad = mgr.joinRoom('s2', 'ZZZZZ', 'Bob');
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.code).toBe('ROOM_NOT_FOUND');

    // Name taken (case-insensitive)
    const dup = mgr.joinRoom('s2', r1.code.toLowerCase(), 'malhar');
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.code).toBe('NAME_TAKEN');

    // Valid join with lowercase code
    const j2 = mgr.joinRoom('s2', r1.code.toLowerCase(), 'Bob');
    expect(j2.ok).toBe(true);

    // Room full
    const j3 = mgr.joinRoom('s3', r1.code, 'Cara');
    expect(j3.ok).toBe(false);
    if (!j3.ok) expect(j3.code).toBe('ROOM_FULL');

    // MAX_ROOMS cap
    const r2 = mgr.createRoom('s4', { playerName: 'Dan' });
    expect(r2.ok).toBe(true);
    const r3 = mgr.createRoom('s5', { playerName: 'Eve' });
    expect(r3.ok).toBe(false);
    if (!r3.ok) expect(r3.code).toBe('SERVER_FULL');
  });

  it('enforces host-only actions, host migration on disconnect/leave, and kick', () => {
    const { broadcaster, notices, kicked } = createMockBroadcaster();
    const mgr = new RoomManager({ maxRooms: 10, broadcaster });

    const r = mgr.createRoom('s1', { playerName: 'Host' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const j = mgr.joinRoom('s2', r.code, 'Guest');
    expect(j.ok).toBe(true);
    if (!j.ok) return;

    const room = mgr.getRoom(r.code)!;

    // Guest cannot run host-only actions
    expect(room.renameRoom('s2', 'Nope')).toMatchObject({ ok: false, code: 'NOT_HOST' });
    expect(room.setMode('s2', 'flip')).toMatchObject({ ok: false, code: 'NOT_HOST' });
    expect(room.updateSettings('s2', { startingHand: 5 })).toMatchObject({ ok: false, code: 'NOT_HOST' });
    expect(room.setBots('s2', 1)).toMatchObject({ ok: false, code: 'NOT_HOST' });
    expect(room.kickPlayer('s2', r.playerId)).toMatchObject({ ok: false, code: 'NOT_HOST' });
    expect(room.startGame('s2')).toMatchObject({ ok: false, code: 'NOT_HOST' });

    // Host disconnects -> migrates after 60s
    mgr.handleDisconnect('s1');
    vi.advanceTimersByTime(59_000);
    expect(room.hostId).toBe(r.playerId);
    vi.advanceTimersByTime(2_000);
    expect(room.hostId).toBe(j.playerId);
    expect(notices.some((n) => n.kind === 'hostChanged' && n.playerId === j.playerId)).toBe(true);

    // New host kicks original host
    const kRes = room.kickPlayer('s2', r.playerId);
    expect(kRes.ok).toBe(true);
    expect(kicked.length).toBe(0); // s1 was already disconnected
  });

  it('caps setBots at free seats and removes a bot when a human joins a full room', () => {
    const { broadcaster } = createMockBroadcaster();
    const mgr = new RoomManager({ maxRooms: 10, broadcaster });
    const r = mgr.createRoom('s1', { playerName: 'Host', maxSeats: 3 });
    if (!r.ok) throw new Error('create failed');
    const room = mgr.getRoom(r.code)!;

    room.setBots('s1', 5); // capped to 2 free seats
    expect(room.getRoomStatePayload().botCount).toBe(2);
    expect(room.getRoomStatePayload().seats).toHaveLength(3);

    // Human joins full room -> removes 1 bot
    const j = mgr.joinRoom('s2', r.code, 'Alice');
    expect(j.ok).toBe(true);
    expect(room.getRoomStatePayload().botCount).toBe(1);
    expect(room.getRoomStatePayload().seats).toHaveLength(3);
  });

  it('validates forced mode settings and resets settings on setMode', () => {
    const { broadcaster } = createMockBroadcaster();
    const mgr = new RoomManager({ maxRooms: 10, broadcaster });
    const r = mgr.createRoom('s1', { playerName: 'Host', mode: 'classic' });
    if (!r.ok) throw new Error('create failed');
    const room = mgr.getRoom(r.code)!;

    expect(room.updateSettings('s1', { stacking: 'any' }).ok).toBe(true);
    expect(room.settings.stacking).toBe('any');

    // Switching to nomercy resets settings to No Mercy defaults
    expect(room.setMode('s1', 'nomercy').ok).toBe(true);
    expect(room.settings.stacking).toBe('equalOrHigher');
    expect(room.settings.drawUntilPlayable).toBe(true);
    expect(room.settings.sevenZero).toBe(true);

    // Attempting to disable forced No Mercy settings fails
    expect(room.updateSettings('s1', { drawUntilPlayable: false })).toMatchObject({
      ok: false,
      code: 'INVALID_SETTINGS',
    });
    expect(room.updateSettings('s1', { sevenZero: false })).toMatchObject({
      ok: false,
      code: 'INVALID_SETTINGS',
    });
  });

  it('handles turn timer expiry, auto-AFK after 2 timeouts, and AFK toggle', async () => {
    const { broadcaster, notices } = createMockBroadcaster();
    const mgr = new RoomManager({ maxRooms: 10, broadcaster });
    const r = mgr.createRoom('s1', { playerName: 'P1', maxSeats: 2 });
    if (!r.ok) throw new Error('create failed');
    const j = mgr.joinRoom('s2', r.code, 'P2');
    if (!j.ok) throw new Error('join failed');

    const room = mgr.getRoom(r.code)!;
    room.updateSettings('s1', { turnTimerSeconds: 10 });
    room.startGame('s1', 42);

    const firstActor = getActiveActorId(room.getGameState()!)!;
    const initialSeq = room.getSeq();

    // First timeout
    vi.advanceTimersByTime(10_000);
    await Promise.resolve();
    expect(room.getSeq()).toBeGreaterThan(initialSeq);

    // Toggle AFK manually
    expect(room.setAfk('s1', true).ok).toBe(true);
    expect(notices.some((n) => n.kind === 'afkOn' && n.playerId === r.playerId)).toBe(true);
    expect(room.setAfk('s1', false).ok).toBe(true);
    expect(notices.some((n) => n.kind === 'afkOff' && n.playerId === r.playerId)).toBe(true);

    // Let firstActor time out again to verify auto-AFK triggers after 2 consecutive timeouts
    for (let i = 0; i < 6; i++) {
      vi.advanceTimersByTime(10_000);
      await Promise.resolve();
    }
    expect(notices.some((n) => n.kind === 'autoAfk')).toBe(true);
    expect(firstActor).toBeTruthy();
  });

  it('cleans up empty lobbies after 2 minutes and enforces chat/reaction rate limits', () => {
    const { broadcaster } = createMockBroadcaster();
    const mgr = new RoomManager({ maxRooms: 10, broadcaster });
    const r = mgr.createRoom('s1', { playerName: 'P1' });
    if (!r.ok) throw new Error('create failed');
    const room = mgr.getRoom(r.code)!;

    // Chat rate limit (700ms)
    expect(room.sendChat('s1', 'Hello').ok).toBe(true);
    expect(room.sendChat('s1', 'Too fast')).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
    vi.advanceTimersByTime(700);
    expect(room.sendChat('s1', 'Now ok').ok).toBe(true);

    // Reaction rate limit (400ms)
    expect(room.sendReaction('s1', 'fire').ok).toBe(true);
    expect(room.sendReaction('s1', 'gg')).toMatchObject({ ok: false, code: 'RATE_LIMITED' });
    vi.advanceTimersByTime(400);
    expect(room.sendReaction('s1', 'gg').ok).toBe(true);

    // Empty lobby cleanup after 2 minutes
    mgr.leaveRoom('s1');
    vi.advanceTimersByTime(119_000);
    expect(mgr.getRoomCount()).toBe(1);
    vi.advanceTimersByTime(2_000);
    expect(mgr.getRoomCount()).toBe(0);
  });
});
