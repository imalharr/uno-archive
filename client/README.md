# `@uno-archive/client`

Vite + React + TypeScript client for UNO Archive. Renders the home screen, live lobby, and SVG candlelit dungeon-library game table for Classic, Flip, and No Mercy across desktop and mobile viewports.

## Structure

- `src/services/socket.ts`: typed Socket.IO wrapper and `GET /health` wake-up ping.
- `src/store/useAppStore.ts`: Zustand store handling server wake-up, auto-resume from `localStorage`, `seq` gap sync, server-clock offset, room state, and game view.
- `src/pages/HomePage.tsx`: create/join room with SVG card-stack mode selector and invite-link support (`/room/:code`).
- `src/pages/LobbyPage.tsx`: hanging plaque rename, invite copy buttons, curved seat preview, host controls, and full house-rules panel.
- `src/pages/RoomPage.tsx`: routes between reconnecting state, invite join form, lobby, and live table.
- `src/pages/DevTablePage.tsx`: `/dev/table` visual fixture playground (dev builds only).
- `src/components/table/`: `GameTable`, `Hand`, `Card`, `CardBack`, `SceneParts` (`Backdrop`, `TableSurface`, `Candles`, `Plaque`, `DirectionArrow`, `Seat`, `CenterPiles`), and `layout.ts`.

## Environment Variables (`client/.env.example`)

| Variable | Default | Description |
| --- | --- | --- |
| `VITE_SERVER_URL` | `http://localhost:3001` | URL of the `@uno-archive/server` instance. |

## Running in PowerShell

```powershell
Set-Location "c:\Users\Meghmalhar\Documents\Tech\UNO Website\uno-archive"
npm run dev
```

This runs both `server` (port `3001`) and `client` (port `5173`) together.

## Dev Fixtures (`/dev/table`)

In dev mode, open `http://localhost:5173/dev/table` with optional query params:
- `mode=classic|flip|nomercy`
- `players=2..10`
- `side=light|dark`
- `viewport=desktop|mobile`
- `stack=1`, `uno=1`, `reverse=1`, `panel=0`

Capture all Phase 3 review screenshots to `reference/screenshots/phase3/`:

```powershell
npm run shots -w client
```
