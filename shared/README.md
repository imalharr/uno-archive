# `@uno-archive/shared`

Pure, immutable, JSON-serializable UNO rule engine supporting **Classic UNO**, **UNO Flip**, and **UNO Show 'Em No Mercy**. Uses a seeded Mulberry32 PRNG (`rngState`) with zero Node or DOM dependencies.

## Public API

- `createGame(mode, players, settings?, seed?)` — builds the deck, deals hands, flips the first discard, and returns the initial `GameState`.
- `startNextRound(state, seed?)` — preserves cumulative scores and `roundHistory`, increments `roundNumber`, and deals a fresh round.
- `getLegalActions(state, playerId)` — returns every legal `Action` for `playerId` in the current phase (used by server validation, client highlighting, and bots).
- `applyAction(state, action)` — pure state transition returning `{ ok: true, state, events }` or `{ ok: false, code, message }`.
- `viewFor(state, playerId)` — returns a sanitized `GameView` containing only `playerId`'s own hand, opponent card counts, and `drawPileCount` (never leaks other hands or draw pile order).
- `scoreRound(state, winnerId?)` — sums remaining opponent card values (active side only in Flip).
- `autoPlayChoice(state, playerId)` — heuristic legal action selector for AFK autopilot and bots (prefers non-wild legal cards, picks most-held color, swaps with fewest-card opponent).

## Actions

| Action | Fields | Description |
| --- | --- | --- |
| `playCard` | `playerId`, `cardId`, `chosenColor?`, `swapTargetId?` | Play a legal card on your turn (or stack during `challengeWindow` if stacking is enabled). |
| `drawCard` | `playerId` | Draw 1 card, draw until playable, or accept a pending stacked draw penalty. |
| `passAfterDraw` | `playerId` | Pass after drawing a playable card (disabled when `forcePlayDrawn` is true). |
| `chooseColor` | `playerId`, `color` | Choose the active color during `chooseColor` phase (including next player for Color Roulette). |
| `chooseSwapTarget` | `playerId`, `targetPlayerId` | Choose an opponent to swap hands with after playing a `7` with `sevenZero` enabled. |
| `challenge` | `playerId` | Challenge a Wild Draw Four (Classic) or Wild Draw Color (Flip). |
| `declineChallenge` | `playerId` | Decline to challenge and accept the draw penalty. |
| `callUno` | `playerId` | Clear your own UNO vulnerability when down to 1 card. |
| `catchUno` | `playerId`, `targetPlayerId` | Catch a vulnerable opponent before the next player acts; they draw `unoPenalty` cards. |
| `jumpIn` | `playerId`, `cardId`, `chosenColor?`, `swapTargetId?` | Play an exact face match out of turn when `jumpIn` is enabled. |

## Events

`cardPlayed`, `cardsDrawn`, `playerSkipped`, `directionReversed`, `sideFlipped`, `colorChosen`, `handsSwapped`, `handsPassed`, `unoCalled`, `unoCaught`, `challengeResolved`, `playerEliminated`, `discardAll`, `colorRouletteResolved`, `reshuffled`, `roundOver`, `matchOver`.

## Settings

| Setting | Default | Notes |
| --- | --- | --- |
| `startingHand` | `7` | Initial cards dealt per player. |
| `targetScore` | `500` | Points to win the match (`0` = single round). |
| `turnTimerSeconds` | `45` | Turn timer for Phase 2 server (`0` = off). |
| `unoPenalty` | `2` | Cards drawn when caught without calling UNO. |
| `stacking` | `'off'` (`'equalOrHigher'` in No Mercy) | `'off' \| 'equalOrHigher' \| 'any'`. |
| `jumpIn` | `false` | Exact-match out-of-turn play. |
| `sevenZero` | `false` (forced `true` in No Mercy) | `7` swaps hands; `0` rotates all hands in play direction. |
| `drawUntilPlayable` | `false` (forced `true` in No Mercy) | Draw until a playable card is found (not used when taking a stacked penalty). |
| `forcePlayDrawn` | `false` | Disallow `passAfterDraw` when a drawn card is playable. |
| `challengeEnabled` | `true` | Enable Wild Draw Four (Classic) and Wild Draw Color (Flip) challenges. |
| `mercyLimit` | `25` | No Mercy elimination threshold (forced on in No Mercy). |

## Rule Decisions

- **First discard**: Wild Draw Four (Classic), Wild Draw Two (Flip), and all Wilds (No Mercy) are returned to the draw pile and reshuffled until another card appears. A regular Wild lets player 1 choose the color. Skip, Reverse, Draw, and Flip apply their standard first-card effect.
- **2-player Reverse**: Acts as Skip (actor plays again).
- **Wild Color Roulette (No Mercy)**: Per Mattel's official rules, the **next player** chooses the color, reveals cards until matching that color, adds all revealed cards to their hand, and loses their turn.
- **No Mercy stacking**: Per Mattel's official rules, `equalOrHigher` checks draw value only (color does not need to match).
- **UNO Flip scoring**: Per Mattel's official rules, only the active side (Light or Dark) at round end is scored.
- **Stuck-state safety**: If both `drawPile` and recyclable `discardPile`/`setAside` cards are empty, drawing stops without throwing and the turn passes safely.

## `UNVERIFIED` Items

| Item | Location | Status / Notes |
| --- | --- | --- |
| Exact per-card breakdown of the 168-card No Mercy deck | `shared/src/decks/nomercy.ts` | Total of 168 cards is confirmed by Mattel (`HVW18-Eng.pdf`), which does not list itemized counts per card. Current table sums to 168 (80 numbers + 64 colored actions + 24 wilds) based on community retail-deck inventories and is marked `verified: false` / `UNVERIFIED`. |
