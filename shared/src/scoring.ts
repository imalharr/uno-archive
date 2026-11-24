import { getActiveFace } from './rules.js';
import { Card, CardFace, GameState, Mode, Side } from './types.js';

/**
 * Returns the point value of a single card face for the given mode and side.
 * - Classic: numbers face value; Skip/Reverse/Draw Two = 20; Wild/Wild Draw Four = 50.
 * - Flip (active side at round end):
 *   - Light: numbers face value, Draw One = 10, Reverse/Skip/Flip = 20, Wild = 40, Wild Draw Two = 50.
 *   - Dark: numbers face value, Draw Five/Reverse/Flip = 20, Skip Everyone = 30, Wild = 40, Wild Draw Color = 60.
 * - No Mercy: numbers face value, any colored action = 20, any wild action = 50.
 */
export function getFacePoints(mode: Mode, face: CardFace): number {
  if (face.kind === 'number') {
    return face.value ?? 0;
  }

  if (mode === 'classic') {
    if (face.color === 'wild') return 50;
    return 20;
  }

  if (mode === 'flip') {
    if (face.kind === 'wild') return 40;
    if (face.kind === 'wildDraw') return 50;
    if (face.kind === 'wildDrawColor') return 60;
    if (face.kind === 'draw' && face.value === 1) return 10;
    if (face.kind === 'skipEveryone') return 30;
    return 20;
  }

  // No Mercy
  if (face.color === 'wild') return 50;
  return 20;
}

export function getCardPoints(mode: Mode, card: Card, side: Side): number {
  return getFacePoints(mode, getActiveFace(card, side));
}

/**
 * Computes the round score earned by the round winner:
 * the sum of card values remaining in all other players' hands.
 * In Flip, only the active side at round end is scored.
 */
export function scoreRound(state: GameState, winnerId?: string): number {
  const resolvedWinnerId = winnerId ?? state.roundWinnerId;
  let total = 0;

  for (const player of state.players) {
    if (player.id === resolvedWinnerId) continue;
    for (const card of player.hand) {
      total += getCardPoints(state.mode, card, state.currentSide);
    }
  }

  return total;
}

export function isMatchWon(state: GameState, winnerId: string, newScore: number): boolean {
  if (state.settings.targetScore <= 0) {
    return true;
  }
  return newScore >= state.settings.targetScore && state.scores[winnerId] !== undefined;
}
