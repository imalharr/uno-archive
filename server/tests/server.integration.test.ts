import { afterEach, describe, expect, it } from 'vitest';
import { io as createClient, Socket } from 'socket.io-client';
import {
  ActiveColor,
  ClientActionIntent,
  ClientToServerEvents,
  DARK_COLORS,
  GameStatePayload,
  GameView,
  getActiveFace,
  LIGHT_COLORS,
  MatchOverPayload,
  MODES,
  ServerToClientEvents,
} from '@uno-archive/shared';
import { UnoServer } from '../src/SocketServer.js';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

function emitAck<T>(
  socket: ClientSocket,
  event: string,
  payload: unknown,
): Promise<T> {
  return new Promise((resolve) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (socket as any).emit(event, payload, (res: T) => resolve(res));
  });
}

function chooseIntentFromView(view: GameView): ClientActionIntent | null {
  if (view.phase === 'roundOver' || view.phase === 'matchOver') return null;

  if (view.unoVulnerablePlayerId === view.viewerId) {
    return { type: 'callUno' };
  }

  if (view.phase === 'chooseColor') {
    if (view.pendingColorChoicePlayerId !== view.viewerId) return null;
    const valid: readonly ActiveColor[] =
      view.mode === 'flip' && view.currentSide === 'dark' ? DARK_COLORS : LIGHT_COLORS;
    return { type: 'chooseColor', color: valid[0]! };
  }

  if (view.phase === 'chooseSwapTarget') {
    if (view.pendingSwapPlayerId !== view.viewerId) return null;
    const target = view.players.find((p) => !p.eliminated && p.id !== view.viewerId);
    return target ? { type: 'chooseSwapTarget', targetPlayerId: target.id } : null;
  }

  if (view.phase === 'challengeWindow') {
    if (view.pendingChallenge?.challengerId !== view.viewerId) return null;
    return { type: 'declineChallenge' };
  }

  if (view.currentPlayerId !== view.viewerId) return null;

  if (view.drawnPlayableCardId !== null) {
    return { type: 'playCard', cardId: view.drawnPlayableCardId };
  }

  const top = view.topDiscard;
  const topFace = top ? getActiveFace(top, view.currentSide) : null;

  for (const card of view.hand) {
    const face = getActiveFace(card, view.currentSide);
    if (view.pendingDraw) {
      const drawVal =
        face.kind === 'draw' || face.kind === 'wildDraw' || face.kind === 'wildReverseDraw4'
          ? (face.value ?? 0)
          : 0;
      if (drawVal > 0 && view.settings.stacking !== 'off') {
        if (
          view.settings.stacking === 'any' ||
          (view.mode === 'nomercy'
            ? drawVal >= view.pendingDraw.minValue
            : face.kind === view.pendingDraw.sourceKind && drawVal >= view.pendingDraw.minValue)
        ) {
          return { type: 'playCard', cardId: card.id };
        }
      }
      continue;
    }

    if (
      face.color === 'wild' ||
      face.color === view.currentColor ||
      (topFace &&
        ((face.kind === 'number' && topFace.kind === 'number' && face.value === topFace.value) ||
          (face.kind !== 'number' &&
            face.kind === topFace.kind &&
            (face.kind !== 'draw' || face.value === topFace.value))))
    ) {
      return { type: 'playCard', cardId: card.id };
    }
  }

  return { type: 'drawCard' };
}

describe('UnoServer Socket.IO integration tests', () => {
  const servers: UnoServer[] = [];
  const sockets: ClientSocket[] = [];

  afterEach(async () => {
    for (const s of sockets.splice(0)) {
      s.disconnect();
    }
    for (const srv of servers.splice(0)) {
      await srv.close();
    }
  });

  async function startTestServer() {
    const srv = new UnoServer({
      config: { port: 0, clientOrigins: ['*'], logLevel: 'silent' },
      timing: {
        botMinDelayMs: 5,
        botMaxDelayMs: 15,
        afkDelayMs: 15,
        roundAutoAdvanceMs: 30,
      },
    });
    servers.push(srv);
    const port = await srv.start();
    return { srv, url: `http://127.0.0.1:${port}` };
  }

  function connectClient(url: string): Promise<ClientSocket> {
    return new Promise((resolve, reject) => {
      const s: ClientSocket = createClient(url, { transports: ['websocket'] });
      sockets.push(s);
      s.on('connect', () => resolve(s));
      s.on('connect_error', reject);
    });
  }

  it('serves GET /health with ok, uptime, and rooms', async () => {
    const { url } = await startTestServer();
    const res = await fetch(`${url}/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; uptime: number; rooms: number };
    expect(body.ok).toBe(true);
    expect(typeof body.uptime).toBe('number');
    expect(body.rooms).toBe(0);
  });

  for (const mode of MODES) {
    it(`plays a full ${mode} game with 3 human sockets + 1 bot and never leaks hidden info`, async () => {
      const { srv, url } = await startTestServer();
      const [s1, s2, s3] = await Promise.all([
        connectClient(url),
        connectClient(url),
        connectClient(url),
      ]);

      const cRes = await emitAck<{ ok: true; code: string; playerId: string; playerToken: string }>(
        s1,
        'createRoom',
        { playerName: 'Alice', roomName: `Test ${mode}`, mode, maxSeats: 4 },
      );
      expect(cRes.ok).toBe(true);
      await emitAck(s2, 'joinRoom', { code: cRes.code, playerName: 'Bob' });
      await emitAck(s3, 'joinRoom', { code: cRes.code, playerName: 'Cara' });
      await emitAck(s1, 'setBots', { count: 1 });
      await emitAck(s1, 'updateSettings', { settings: { targetScore: 0, turnTimerSeconds: 0 } });

      let leaked = false;
      const room = srv.rooms.getRoom(cRes.code)!;

      const matchDone = new Promise<MatchOverPayload>((resolve) => {
        s1.on('matchOver', resolve);
      });

      const wirePlayer = (sock: ClientSocket) => {
        sock.on('gameState', (gs: GameStatePayload) => {
          const raw = JSON.stringify(gs);
          if (raw.includes('"drawPile"')) leaked = true;
          const serverState = room.getGameState();
          if (serverState) {
            const ownIds = new Set(gs.view.hand.map((c) => c.id));
            for (const p of serverState.players) {
              if (p.id === gs.view.viewerId) continue;
              for (const c of p.hand) {
                if (ownIds.has(c.id)) leaked = true;
              }
            }
          }

          const intent = chooseIntentFromView(gs.view);
          if (intent) {
            const send = () => {
              sock.emit('action', intent, (ackRes) => {
                if (!ackRes.ok && ackRes.code === 'RATE_LIMITED') {
                  setTimeout(send, 60);
                }
              });
            };
            setTimeout(send, 5);
          }
        });
      };

      wirePlayer(s1);
      wirePlayer(s2);
      wirePlayer(s3);

      const startRes = await emitAck<{ ok: boolean }>(s1, 'startGame', {});
      expect(startRes.ok).toBe(true);

      const over = await matchDone;
      expect(over.winnerId).toBeTruthy();
      expect(leaked).toBe(false);

      // Rematch returns room to lobby
      const remRes = await emitAck<{ ok: boolean }>(s1, 'rematch', {});
      expect(remRes.ok).toBe(true);
      expect(room.status).toBe('lobby');
    }, 20_000);
  }

  it('restores seat, hand, and seq on reconnect via resume and rejects bad tokens', async () => {
    const { url } = await startTestServer();
    const s1 = await connectClient(url);
    const s2 = await connectClient(url);

    const cRes = await emitAck<{ ok: true; code: string; playerId: string; playerToken: string }>(
      s1,
      'createRoom',
      { playerName: 'Host', mode: 'classic' },
    );
    const jRes = await emitAck<{ ok: true; code: string; playerId: string; playerToken: string }>(
      s2,
      'joinRoom',
      { code: cRes.code, playerName: 'Guest' },
    );
    await emitAck(s1, 'updateSettings', { settings: { turnTimerSeconds: 0 } });

    let guestHandBefore: number[] = [];
    const gotInitial = new Promise<void>((resolve) => {
      s2.once('gameState', (gs) => {
        guestHandBefore = gs.view.hand.map((c) => c.id);
        resolve();
      });
    });

    await emitAck(s1, 'startGame', {});
    await gotInitial;
    expect(guestHandBefore.length).toBeGreaterThan(0);

    // Disconnect guest
    s2.disconnect();

    // New socket tries bad token
    const s3 = await connectClient(url);
    const badRes = await emitAck<{ ok: false; code: string }>(s3, 'resume', {
      code: cRes.code,
      playerToken: '00000000000000000000000000000000',
    });
    expect(badRes.ok).toBe(false);
    expect(badRes.code).toBe('INVALID_TOKEN');

    // Resume with real token
    const resumedState = new Promise<GameStatePayload>((resolve) => {
      s3.once('gameState', resolve);
    });
    const okRes = await emitAck<{ ok: true; playerId: string }>(s3, 'resume', {
      code: cRes.code,
      playerToken: jRes.playerToken,
    });
    expect(okRes.ok).toBe(true);
    expect(okRes.playerId).toBe(jRes.playerId);

    const gsAfter = await resumedState;
    expect(gsAfter.view.hand.map((c) => c.id)).toEqual(guestHandBefore);
    expect(gsAfter.seq).toBeGreaterThanOrEqual(1);
  });

  it('rejects bad payloads (control chars), unknown events, and serializes simultaneous race actions', async () => {
    const { url } = await startTestServer();
    const s1 = await connectClient(url);
    const s2 = await connectClient(url);

    // Control char in display name rejected
    const badName = await emitAck<{ ok: false; code: string }>(s1, 'createRoom', {
      playerName: 'Bad\x07Name',
    });
    expect(badName.ok).toBe(false);
    expect(badName.code).toBe('BAD_PAYLOAD');

    // Unknown event rejected
    const unknownRes = await emitAck<{ ok: false; code: string }>(s1, 'totallyUnknownEvent', {});
    expect(unknownRes.ok).toBe(false);
    expect(unknownRes.code).toBe('BAD_PAYLOAD');

    // Race test: two simultaneous drawCard actions from the active player — only the first can succeed
    const cRes = await emitAck<{ ok: true; code: string; playerId: string }>(s1, 'createRoom', {
      playerName: 'P1',
      mode: 'classic',
    });
    await emitAck(s2, 'joinRoom', { code: cRes.code, playerName: 'P2' });
    await emitAck(s1, 'updateSettings', { settings: { turnTimerSeconds: 0 } });
    const firstGs = new Promise<GameStatePayload>((resolve) => {
      s1.once('gameState', resolve);
    });
    await emitAck(s1, 'startGame', {});
    const gs = await firstGs;
    const activeSock = gs.view.currentPlayerId === cRes.playerId ? s1 : s2;
    const intent = gs.view.phase === 'chooseColor' ? { type: 'chooseColor', color: 'red' } : { type: 'drawCard' };

    const [a1, a2] = await Promise.all([
      emitAck<{ ok: boolean; code?: string }>(activeSock, 'action', intent),
      emitAck<{ ok: boolean; code?: string }>(activeSock, 'action', intent),
    ]);
    expect(Number(a1.ok) + Number(a2.ok)).toBe(1);
  });

  it('completes a full match with 1 AFK human + 3 bots in all three modes without stalls', async () => {
    const { url } = await startTestServer();
    for (const mode of MODES) {
      const host = await connectClient(url);
      const cRes = await emitAck<{ ok: true; code: string }>(host, 'createRoom', {
        playerName: 'AfkHost',
        mode,
        maxSeats: 4,
      });
      expect(cRes.ok).toBe(true);
      await emitAck(host, 'setBots', { count: 3 });
      await emitAck(host, 'updateSettings', {
        settings: { targetScore: 0, botDifficulty: 'hard' },
      });
      await emitAck(host, 'setAfk', { afk: true });

      const matchDone = new Promise<MatchOverPayload>((resolve) => {
        host.once('matchOver', resolve);
      });
      const startRes = await emitAck<{ ok: boolean }>(host, 'startGame', {});
      expect(startRes.ok).toBe(true);

      const over = await matchDone;
      expect(over.winnerId).toBeTruthy();
      host.disconnect();
    }
  }, 25_000);
});
