# `@uno-archive/shared` Bot Brain (`shared/src/bots/`)

Pure, deterministic, no-peek UNO bot AI and AFK autopilot for **Classic**, **Flip**, and **Show 'Em No Mercy**.

## Observation & Memory

- **`BotObservation`** (`buildBotObservation(view)`): built strictly from `viewFor(state, botId)`. Contains only the bot's own visible hand faces (in UNO Flip, the opposite face is stripped so the bot cannot peek), the top discard face, card counts, scores, phase, direction, and settings. It never contains other players' hands or `drawPile` order.
- **`BotMemory`** (`createBotMemory()`, `updateBotMemory(memory, events, view)`): plain JSON object updated solely from the public `events` stream:
  - `lackedColors`: colors each opponent recently drew on without playing.
  - `playedByColor`: approximate count of cards played per color since the last reshuffle/flip.
  - `recentBigGains`: opponents who recently drew 4+ cards.
  - `turnsObserved`: total observed plays.

## Difficulty Levels

- **Easy**: picks randomly among legal plays, forgets to call UNO ~30% of the time, rarely catches others (~15%), never jumps in, random color/swap/challenge choices.
- **Normal**: dumps high-point cards early, holds wilds until needed, picks its most-held color, hurts low-card opponents with action cards, evaluates Discard All / 7-0 / Flip / No Mercy mercy-limit danger, reliably calls UNO and catches forgetful opponents.
- **Hard**: everything Normal does, plus uses `BotMemory` to lead opponents into colors they lack, targets score leaders and 1-card threats, computes challenge odds (`P(guilty) >= 0.52`), chooses optimal Color Roulette colors from deck-remaining counts, and uses Jump-In opportunistically.
- **AFK Autopilot (`chooseAfkAction`)**: conservative Normal brain — always calls UNO, never jumps in, avoids risky challenges (`P(guilty) >= 0.75`) and bad 7-swaps.

## Human-Like Timing

`computeBotDelayMs(obs, difficulty, rngState)` returns 500–900 ms for fast/obvious situations (stacks, low hand) and up to ~2100 ms for Hard decisions, with seeded jitter.

## Running the Arena & Strength Suite (PowerShell)

```powershell
Set-Location "c:\Users\Meghmalhar\Documents\Tech\UNO Website\uno-archive"
npm run bots:arena -w shared
npm run test:strength -w shared
```
