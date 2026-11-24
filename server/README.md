# `@uno-archive/server`

Authoritative, in-memory Socket.IO + Express server for UNO Archive. Owns rooms, seats, reconnect tokens, turn timers, AFK autopilot, chat/reactions, and the Phase 1 `@uno-archive/shared` rule engine.

## Running in PowerShell

```powershell
Set-Location "c:\Users\Meghmalhar\Documents\Tech\UNO Website\uno-archive"
npm run build
npm run dev -w server
```

Run the live 3-mode bot simulation:

```powershell
npm run sim -w server
```

## Environment Variables (`server/.env.example`)

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `3001` | HTTP & Socket.IO listen port. |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Comma-separated allowed CORS origins for Express and Socket.IO. |
| `MAX_ROOMS` | `200` | Maximum simultaneous live rooms (`SERVER_FULL` above this). |
| `LOG_LEVEL` | `info` | Pino log level (`debug`, `info`, `warn`, `error`, `silent`). Tokens and hands are never logged. |

## HTTP Endpoints

- `GET /health` → `{ ok: true, uptime: <seconds>, rooms: <count> }` (used to wake sleeping free-tier hosts).

## Socket.IO Protocol

Every inbound event is validated with `zod` (`shared/src/protocol.ts`), capped at 16 KB (`maxHttpBufferSize`), rate-limited (~20 events/sec burst, disconnected after repeated violations), and responds via ack callback: `{ ok: true, ... }` or `{ ok: false, code, message }`.

### Client → Server Events

| Event | Payload | Ack (`ok: true`) |
| --- | --- | --- |
| `createRoom` | `{ playerName, roomName?, mode?, maxSeats? }` | `{ ok: true, code, playerId, playerToken }` |
| `joinRoom` | `{ code, playerName }` | `{ ok: true, code, playerId, playerToken }` |
| `resume` | `{ code, playerToken }` | `{ ok: true, code, playerId }` |
| `leaveRoom` | `{}` | `{ ok: true }` |
| `updateSettings` | `{ settings?, maxSeats? }` (host, lobby only) | `{ ok: true }` |
| `setMode` | `{ mode }` (host, lobby only; resets settings to mode defaults) | `{ ok: true }` |
| `renameRoom` | `{ roomName }` (host, anytime) | `{ ok: true }` |
| `setBots` | `{ count }` (host, lobby only) | `{ ok: true }` |
| `kickPlayer` | `{ playerId }` (host) | `{ ok: true }` |
| `startGame` | `{}` (host, ≥ 2 seats incl. bots) | `{ ok: true }` |
| `action` | Engine action intent (`playCard`, `drawCard`, `passAfterDraw`, `chooseColor`, `chooseSwapTarget`, `challenge`, `declineChallenge`, `callUno`, `catchUno`, `jumpIn`) | `{ ok: true }` |
| `setAfk` | `{ afk: boolean }` | `{ ok: true }` |
| `nextRound` | `{}` (host, between rounds) | `{ ok: true }` |
| `rematch` | `{}` (host, after match over) | `{ ok: true }` |
| `chat` | `{ text }` (1–200 chars, 1/700 ms) | `{ ok: true }` |
| `reaction` | `{ reactionId }` (`laugh\|cry\|fire\|skull\|clap\|eyes\|rage\|gg`, 1/400 ms) | `{ ok: true }` |
| `requestSync` | `{}` | `{ ok: true }` |

### Server → Client Events

- `roomState`: lobby/room snapshot (`code`, `name`, `mode`, `settings`, `maxSeats`, `botCount`, `hostId`, `status`, `seats`, optional `chatHistory` on join/resume/sync).
- `gameState`: `{ seq, serverTime, turnDeadline, view }` where `view` is strictly `viewFor(state, receiverId)`.
- `events`: `{ seq, events }` engine events for that transition.
- `chatMessage`, `reaction`, `playerNotice`, `roundOver`, `matchOver`, `kicked`.

### Error Codes

`ROOM_NOT_FOUND`, `ROOM_FULL`, `SERVER_FULL`, `NAME_TAKEN`, `NOT_HOST`, `NOT_IN_ROOM`, `NOT_YOUR_TURN`, `ILLEGAL_ACTION`, `GAME_IN_PROGRESS`, `NOT_ENOUGH_PLAYERS`, `INVALID_SETTINGS`, `INVALID_TOKEN`, `INVALID_TARGET`, `RATE_LIMITED`, `BAD_PAYLOAD`, `INTERNAL_ERROR`.

## Timers

- **Turn timer**: when `turnTimerSeconds > 0`, waiting phases get a server deadline (`turnDeadline`). On expiry, `autoPlayChoice` plays for the idle player. Two consecutive timeouts automatically flag the player AFK (`autoAfk`).
- **AFK / Disconnected**: turns auto-play after ~1200 ms. Any manual action clears AFK.
- **Bots**: play via swappable `BotDecisionFn` (default `autoPlayChoice`) after a random 800–1800 ms delay.
- **Round auto-advance**: 15 seconds after `roundOver` (or immediately on host `nextRound`).
- **Host migration**: immediate on host leave; 60 seconds after host disconnect.
- **Room cleanup**: empty lobby deleted after 2 minutes; room with no connected humans deleted after 10 minutes.
