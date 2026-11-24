import { shuffle } from './rng.js';
import {
  ActiveColor,
  Card,
  CardFace,
  DARK_COLORS,
  DEFAULT_SETTINGS,
  GameState,
  GameView,
  LIGHT_COLORS,
  Mode,
  PlayerState,
  Settings,
  Side,
} from './types.js';

export function resolveSettings(mode: Mode, partial?: Partial<Settings>): Settings {
  const base: Settings = {
    ...DEFAULT_SETTINGS,
    ...partial,
  };

  if (mode === 'nomercy') {
    return {
      ...base,
      stacking: partial?.stacking ?? 'equalOrHigher',
      drawUntilPlayable: true,
      sevenZero: true,
      mercyLimit: partial?.mercyLimit && partial.mercyLimit > 0 ? partial.mercyLimit : 25,
    };
  }

  return base;
}

export function getActiveFace(card: Card, side: Side): CardFace {
  if (side === 'dark' && card.dark) {
    return card.dark;
  }
  return card.light;
}

export function getValidColors(mode: Mode, side: Side): readonly ActiveColor[] {
  if (mode === 'flip' && side === 'dark') {
    return DARK_COLORS;
  }
  return LIGHT_COLORS;
}

export function isValidColorForState(state: GameState, color: ActiveColor): boolean {
  return getValidColors(state.mode, state.currentSide).includes(color);
}

export function getTopDiscard(state: GameState): Card | null {
  return state.discardPile.length > 0
    ? state.discardPile[state.discardPile.length - 1]!
    : null;
}

export function getDrawValue(face: CardFace): number {
  if (face.kind === 'draw' || face.kind === 'wildDraw' || face.kind === 'wildReverseDraw4') {
    return face.value ?? 0;
  }
  return 0;
}

export function isCardStackable(state: GameState, card: Card): boolean {
  if (!state.pendingDraw) return false;
  if (state.settings.stacking === 'off') return false;

  const face = getActiveFace(card, state.currentSide);
  const drawVal = getDrawValue(face);
  if (drawVal <= 0) return false;

  if (state.settings.stacking === 'any') {
    return true;
  }

  // equalOrHigher
  if (state.mode === 'classic' || state.mode === 'flip') {
    return face.kind === state.pendingDraw.sourceKind && drawVal >= state.pendingDraw.minValue;
  }

  // No Mercy: equal or higher draw value, color does not need to match
  return drawVal >= state.pendingDraw.minValue;
}

export function isCardPlayable(state: GameState, card: Card): boolean {
  if (state.pendingDraw) {
    return isCardStackable(state, card);
  }

  const face = getActiveFace(card, state.currentSide);
  if (face.color === 'wild') {
    return true;
  }

  if (face.color === state.currentColor) {
    return true;
  }

  const top = getTopDiscard(state);
  if (!top) return true;
  const topFace = getActiveFace(top, state.currentSide);

  if (face.kind === 'number' && topFace.kind === 'number') {
    return face.value === topFace.value;
  }

  if (face.kind !== 'number' && face.kind === topFace.kind) {
    if (face.kind === 'draw') {
      return face.value === topFace.value;
    }
    return true;
  }

  return false;
}

export function isJumpInMatch(state: GameState, card: Card): boolean {
  if (!state.settings.jumpIn) return false;
  if (state.phase !== 'play') return false;
  if (state.pendingDraw !== null) return false;

  const top = getTopDiscard(state);
  if (!top) return false;

  const face = getActiveFace(card, state.currentSide);
  const topFace = getActiveFace(top, state.currentSide);

  if (face.color === 'wild' || topFace.color === 'wild') {
    return false;
  }

  return (
    face.color === topFace.color &&
    face.kind === topFace.kind &&
    face.value === topFace.value
  );
}

export function getActivePlayerCount(players: readonly PlayerState[]): number {
  let count = 0;
  for (const p of players) {
    if (!p.eliminated) count++;
  }
  return count;
}

export function getNextActivePlayerIndex(
  players: readonly PlayerState[],
  fromIndex: number,
  direction: 1 | -1,
  steps = 1,
): number {
  const n = players.length;
  if (n === 0) return 0;
  let idx = fromIndex;
  let remaining = steps;
  let guard = 0;
  const maxGuard = n * (steps + 2);

  while (remaining > 0 && guard < maxGuard) {
    idx = (idx + direction + n) % n;
    guard++;
    if (!players[idx]!.eliminated) {
      remaining--;
    }
  }
  return idx;
}

export interface DrawPileResult {
  drawn: Card[];
  drawPile: Card[];
  discardPile: Card[];
  setAside: Card[];
  rngState: number;
  reshuffledCount: number;
}

export function drawCardsFromPile(
  drawPileInput: readonly Card[],
  discardPileInput: readonly Card[],
  setAsideInput: readonly Card[],
  count: number,
  rngStateInput: number,
): DrawPileResult {
  let drawPile = drawPileInput.slice();
  let discardPile = discardPileInput.slice();
  let setAside = setAsideInput.slice();
  let rngState = rngStateInput;
  const drawn: Card[] = [];
  let reshuffledCount = 0;

  for (let i = 0; i < count; i++) {
    if (drawPile.length === 0) {
      const recyclable: Card[] = [];
      if (discardPile.length > 1) {
        recyclable.push(...discardPile.slice(0, discardPile.length - 1));
        discardPile = [discardPile[discardPile.length - 1]!];
      }
      if (setAside.length > 0) {
        recyclable.push(...setAside);
        setAside = [];
      }
      if (recyclable.length === 0) {
        break;
      }
      const shuffled = shuffle(recyclable, rngState);
      drawPile = shuffled.items;
      rngState = shuffled.rngState;
      reshuffledCount += drawPile.length;
    }

    const card = drawPile.pop();
    if (!card) break;
    drawn.push(card);
  }

  return {
    drawn,
    drawPile,
    discardPile,
    setAside,
    rngState,
    reshuffledCount,
  };
}

/**
 * Returns the IDs of cards in `view.hand` that are currently legal to play
 * (either on the viewer's turn, stacking, or out-of-turn jump-in).
 */
export function getLegalCardIdsFromView(view: GameView): number[] {
  if (view.phase !== 'play' && view.phase !== 'challengeWindow') {
    return [];
  }

  const isMyTurn = view.currentPlayerId === view.viewerId;
  const top = view.topDiscard;
  const topFace = top ? getActiveFace(top, view.currentSide) : null;

  const canStackCard = (card: Card, minValue: number, sourceKind: CardFace['kind']): boolean => {
    if (view.settings.stacking === 'off') return false;
    const face = getActiveFace(card, view.currentSide);
    const drawVal = getDrawValue(face);
    if (drawVal <= 0) return false;
    if (view.settings.stacking === 'any') return true;
    if (view.mode === 'classic' || view.mode === 'flip') {
      return face.kind === sourceKind && drawVal >= minValue;
    }
    return drawVal >= minValue;
  };

  if (view.phase === 'challengeWindow') {
    if (view.pendingChallenge?.challengerId !== view.viewerId) return [];
    if (view.settings.stacking === 'off') return [];
    return view.hand
      .filter((c) =>
        canStackCard(c, view.pendingChallenge!.drawCount, view.pendingChallenge!.cardKind),
      )
      .map((c) => c.id);
  }

  if (isMyTurn) {
    if (view.drawnPlayableCardId !== null) {
      return [view.drawnPlayableCardId];
    }
    if (view.pendingDraw) {
      return view.hand
        .filter((c) =>
          canStackCard(c, view.pendingDraw!.minValue, view.pendingDraw!.sourceKind),
        )
        .map((c) => c.id);
    }
    return view.hand
      .filter((c) => {
        const face = getActiveFace(c, view.currentSide);
        if (face.color === 'wild' || face.color === view.currentColor) return true;
        if (!topFace) return true;
        if (face.kind === 'number' && topFace.kind === 'number') {
          return face.value === topFace.value;
        }
        if (face.kind !== 'number' && face.kind === topFace.kind) {
          return face.kind !== 'draw' || face.value === topFace.value;
        }
        return false;
      })
      .map((c) => c.id);
  }

  // Out-of-turn jump-in
  if (view.settings.jumpIn && view.pendingDraw === null && topFace && topFace.color !== 'wild') {
    return view.hand
      .filter((c) => {
        const face = getActiveFace(c, view.currentSide);
        return (
          face.color === topFace.color &&
          face.kind === topFace.kind &&
          face.value === topFace.value
        );
      })
      .map((c) => c.id);
  }

  return [];
}
