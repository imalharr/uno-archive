import { shuffle } from '../rng.js';
import { Card, CardFace, DARK_COLORS, LIGHT_COLORS } from '../types.js';

/**
 * Official UNO Flip deck: 112 double-sided cards.
 * Light side (red, yellow, green, blue):
 * - two each of 1..9, Draw One, Reverse, Skip, Flip (26 per color = 104)
 * - 4 Wild, 4 Wild Draw Two (8) -> 112 total
 * Dark side (pink, teal, orange, purple):
 * - two each of 1..9, Draw Five, Reverse, Skip Everyone, Flip (26 per color = 104)
 * - 4 Wild, 4 Wild Draw Color (8) -> 112 total
 *
 * Each physical card pairs one light face with one dark face, shuffled once
 * at deck build using the seeded RNG.
 */
export function buildFlipDeck(rngState: number): { cards: Card[]; rngState: number } {
  const lightFaces: CardFace[] = [];
  const darkFaces: CardFace[] = [];

  for (const color of LIGHT_COLORS) {
    for (let n = 1; n <= 9; n++) {
      lightFaces.push({ color, kind: 'number', value: n });
      lightFaces.push({ color, kind: 'number', value: n });
    }
    for (let i = 0; i < 2; i++) {
      lightFaces.push({ color, kind: 'draw', value: 1 });
      lightFaces.push({ color, kind: 'reverse' });
      lightFaces.push({ color, kind: 'skip' });
      lightFaces.push({ color, kind: 'flip' });
    }
  }
  for (let i = 0; i < 4; i++) {
    lightFaces.push({ color: 'wild', kind: 'wild' });
    lightFaces.push({ color: 'wild', kind: 'wildDraw', value: 2 });
  }

  for (const color of DARK_COLORS) {
    for (let n = 1; n <= 9; n++) {
      darkFaces.push({ color, kind: 'number', value: n });
      darkFaces.push({ color, kind: 'number', value: n });
    }
    for (let i = 0; i < 2; i++) {
      darkFaces.push({ color, kind: 'draw', value: 5 });
      darkFaces.push({ color, kind: 'reverse' });
      darkFaces.push({ color, kind: 'skipEveryone' });
      darkFaces.push({ color, kind: 'flip' });
    }
  }
  for (let i = 0; i < 4; i++) {
    darkFaces.push({ color: 'wild', kind: 'wild' });
    darkFaces.push({ color: 'wild', kind: 'wildDrawColor' });
  }

  const shuffledDark = shuffle(darkFaces, rngState);
  const cards: Card[] = lightFaces.map((light, idx) => ({
    id: idx + 1,
    light,
    dark: shuffledDark.items[idx]!,
  }));

  return { cards, rngState: shuffledDark.rngState };
}
