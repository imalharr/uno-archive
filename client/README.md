# `@uno-archive/client`

Vite + React + TypeScript client for UNO Archive. Renders the home screen, live lobby, and fully interactive SVG candlelit dungeon-library game table for Classic, Flip, and No Mercy across desktop and mobile viewports.

## Structure

- `src/services/socket.ts`: typed Socket.IO wrapper and `GET /health` wake-up ping.
- `src/services/audio.ts`: procedural Web Audio API sound effects (11 effects + optional ambient hearth crackle; zero audio files).
- `src/services/animationQueue.ts`: ordered `GameEvent` animation queue with normal/fast/off speeds, `prefers-reduced-motion`, backlog fast-forward, and screen-reader announcements.
- `src/store/useAppStore.ts`: Zustand store handling server wake-up, auto-resume from `localStorage`, `seq` gap sync, server-clock offset, in-flight action lock, chat/reactions, and persisted client settings.
- `src/components/table/`: `GameTable`, `Hand`, `Card`, `CardBack`, `SceneParts`, `GameOverlays`, `ChatPanel`, `ReactionGlyphs` (8 custom SVG glyphs, zero Unicode emoji), and `layout.ts`.

## Controls & Keyboard Shortcuts

- **Desktop**: click a legal card to play; click the draw pile (or `Draw` button) to draw / take a stacked penalty.
- **Mobile**: tap a legal card to select & lift it, then tap it again or press **Play selected**.
- **Keyboard**: `ArrowLeft` / `ArrowRight` move through hand, `Enter` plays selected card, `D` draws, `U` calls UNO, `Escape` closes panels.

## Client Settings (persisted locally)

Accessible via the **Settings** button in the top bar:
- Colour-blind corner shape marks
- Master sound volume & mute
- Ambient hearth crackle (off by default)
- Animation speed (`Normal`, `Fast`, `Off`; `prefers-reduced-motion` is treated as `Off`)

## Running in PowerShell

```powershell
Set-Location "c:\Users\Meghmalhar\Documents\Tech\UNO Website\uno-archive"
npm run dev
```

Run Phase 4 review screenshots (`reference/screenshots/phase4/`):

```powershell
npm run shots:phase4 -w client
```

Run the full Playwright E2E suite (real server + client + 3 browser contexts across all 3 modes):

```powershell
npm run e2e -w client
```
