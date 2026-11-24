export interface ServerConfig {
  port: number;
  clientOrigins: string[];
  maxRooms: number;
  logLevel: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const portRaw = Number(env.PORT ?? 3001);
  const port = Number.isFinite(portRaw) && portRaw >= 0 && portRaw <= 65535 ? portRaw : 3001;

  const originsRaw = env.CLIENT_ORIGIN ?? 'http://localhost:5173';
  const clientOrigins = originsRaw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const maxRoomsRaw = Number(env.MAX_ROOMS ?? 200);
  const maxRooms = Number.isFinite(maxRoomsRaw) && maxRoomsRaw > 0 ? Math.floor(maxRoomsRaw) : 200;

  const logLevel = env.LOG_LEVEL ?? 'info';

  return {
    port,
    clientOrigins,
    maxRooms,
    logLevel,
  };
}
