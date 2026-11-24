# UNO Archive

Live multiplayer UNO web app supporting **UNO Classic**, **UNO Flip**, and **UNO Show 'Em No Mercy**, with a candlelit dungeon-library SVG table, bots (Easy / Normal / Hard), AFK autopilot, house rules, reconnect, chat, custom SVG reactions, and procedural Web Audio.

## Workspaces

- `shared/`: pure, immutable, JSON-serializable rule engine + protocol (`zod`) + no-peek bot brain & arena.
- `server/`: authoritative Node + Express + Socket.IO in-memory game server.
- `client/`: Vite + React + TypeScript SPA with desktop & mobile SVG table.

## Local Development (PowerShell)

```powershell
Set-Location "c:\Users\Meghmalhar\Documents\Tech\UNO Website\uno-archive"
npm install
npm run build
npm run dev
```

Play from your phone on the same Wi-Fi (one command):

```powershell
npm run dev:lan
```

## Verification Commands

```powershell
npm run typecheck
npm run lint
npm run test
npm run bots:arena -w shared
npm run test:strength -w shared
npm run e2e -w client
```

## Deployment

### 1. Server (Render free tier — WebSockets)
- Included [render.yaml](render.yaml) Blueprint and [server/Dockerfile](server/Dockerfile).
- On Render, create a **Blueprint** from this GitHub repo (or a Node Web Service with build `npm ci && npm run build -w shared && npm run build -w server`, start `npm run start -w server`, health check `/health`).
- Set `CLIENT_ORIGIN` to your Vercel URL (e.g. `https://uno-archive.vercel.app`).

### 2. Client (Vercel)
- Included [vercel.json](vercel.json) with SPA rewrites for `/room/:code` and monorepo build command.
- Set `VITE_SERVER_URL` to your Render server URL (e.g. `https://uno-archive-server.onrender.com`).
