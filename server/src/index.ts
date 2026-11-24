import { UnoServer } from './SocketServer.js';

const server = new UnoServer();

async function main() {
  await server.start();
}

const shutdown = async (signal: string) => {
  server.logger.info({ signal }, 'Shutting down UNO Archive server');
  await server.close();
  process.exit(0);
};

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

void main();
