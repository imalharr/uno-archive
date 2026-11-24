import { createServer } from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import { DEFAULT_SETTINGS, MODES } from '@uno-archive/shared';

const app = express();
app.use(cors());

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    modes: MODES,
    defaultStartingHand: DEFAULT_SETTINGS.startingHand,
  });
});

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*' },
});

io.on('connection', (socket) => {
  socket.emit('hello', { message: 'UNO Archive server ready', modes: MODES });
});

const port = Number(process.env.PORT ?? 3001);
httpServer.listen(port, () => {
  console.log(`UNO Archive server listening on http://localhost:${port}`);
});
