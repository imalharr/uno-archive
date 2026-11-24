import { Card, LIGHT_COLORS } from '../types.js';

/**
 * Official Classic UNO deck: 108 cards.
 * Per color (red, yellow, green, blue):
 * - one 0
 * - two each of 1..9
 * - two each of Skip, Reverse, Draw Two
 * Plus 4 Wild and 4 Wild Draw Four.
 */
export function buildClassicDeck(): Card[] {
  const cards: Card[] = [];
  let id = 1;

  for (const color of LIGHT_COLORS) {
    cards.push({ id: id++, light: { color, kind: 'number', value: 0 } });
    for (let n = 1; n <= 9; n++) {
      cards.push({ id: id++, light: { color, kind: 'number', value: n } });
      cards.push({ id: id++, light: { color, kind: 'number', value: n } });
    }
    for (let i = 0; i < 2; i++) {
      cards.push({ id: id++, light: { color, kind: 'skip' } });
      cards.push({ id: id++, light: { color, kind: 'reverse' } });
      cards.push({ id: id++, light: { color, kind: 'draw', value: 2 } });
    }
  }

  for (let i = 0; i < 4; i++) {
    cards.push({ id: id++, light: { color: 'wild', kind: 'wild' } });
    cards.push({ id: id++, light: { color: 'wild', kind: 'wildDraw', value: 4 } });
  }

  return cards;
}
