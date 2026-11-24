import { io as createClient, Socket } from 'socket.io-client';
import {
  ClientToServerEvents,
  GameStatePayload,
  MatchOverPayload,
  Mode,
  MODES,
  ServerToClientEvents,
} from '@uno-archive/shared';
import { UnoServer } from './SocketServer.js';

type ClientSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

async function runSimulatedRoom(url: string, mode: Mode): Promise<void> {
  return new Promise((resolve, reject) => {
    const host: ClientSocket = createClient(url, { transports: ['websocket'] });

    host.on('connect_error', reject);
    host.on('matchOver', (payload: MatchOverPayload) => {
      console.log(
        `[${mode}] Match over! Winner: ${payload.winnerId} | Scores: ${JSON.stringify(payload.scores)}`,
      );
      host.disconnect();
      resolve();
    });

    host.on('gameState', (gs: GameStatePayload) => {
      if (gs.seq % 10 === 0) {
        console.log(
          `[${mode}] seq=${gs.seq} phase=${gs.view.phase} color=${gs.view.currentColor} side=${gs.view.currentSide} drawPile=${gs.view.drawPileCount}`,
        );
      }
    });

    host.on('connect', () => {
      host.emit(
        'createRoom',
        { playerName: 'HostAFK', roomName: `Sim ${mode}`, mode, maxSeats: 4 },
        (res) => {
          if (!res.ok) return reject(new Error(res.message));
          console.log(`[${mode}] Created room ${res.code}`);
          host.emit('setBots', { count: 3 }, (bRes) => {
            if (!bRes.ok) return reject(new Error(bRes.message));
            host.emit('updateSettings', { settings: { targetScore: 0 } }, (uRes) => {
              if (!uRes.ok) return reject(new Error(uRes.message));
              // Put host on AFK autopilot so all 4 seats play automatically
              host.emit('setAfk', { afk: true }, (aRes) => {
                if (!aRes.ok) return reject(new Error(aRes.message));
                host.emit('startGame', {}, (sRes) => {
                  if (!sRes.ok) return reject(new Error(sRes.message));
                  console.log(`[${mode}] Game started with 4 seats`);
                });
              });
            });
          });
        },
      );
    });
  });
}

async function main() {
  const server = new UnoServer({
    config: { port: 0, clientOrigins: ['*'], logLevel: 'warn' },
    timing: {
      botMinDelayMs: 15,
      botMaxDelayMs: 35,
      afkDelayMs: 20,
      roundAutoAdvanceMs: 50,
    },
  });

  const port = await server.start();
  const url = `http://127.0.0.1:${port}`;
  console.log(`Simulation server running at ${url}`);

  try {
    await Promise.all(MODES.map((mode) => runSimulatedRoom(url, mode)));
    console.log('All three modes completed cleanly.');
  } finally {
    await server.close();
  }
}

void main();
