import { io, Socket } from 'socket.io-client';
import {
  AckResponse,
  ClientToServerEvents,
  ServerToClientEvents,
} from '@uno-archive/shared';

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export function getServerUrl(): string {
  return import.meta.env.VITE_SERVER_URL ?? 'http://localhost:3001';
}

export async function pingServerHealth(serverUrl = getServerUrl()): Promise<boolean> {
  try {
    const res = await fetch(`${serverUrl}/health`, {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean };
    return data.ok === true;
  } catch {
    return false;
  }
}

export function createAppSocket(serverUrl = getServerUrl()): AppSocket {
  return io(serverUrl, {
    autoConnect: false,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 800,
    reconnectionDelayMax: 4000,
  });
}

export function emitWithAck<T extends Record<string, unknown> = Record<string, never>>(
  socket: AppSocket,
  event: keyof ClientToServerEvents,
  payload: unknown,
): Promise<AckResponse<T>> {
  return new Promise((resolve) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (socket as any).emit(event, payload, (res: AckResponse<T>) => {
      resolve(res);
    });
  });
}
