import { Card, CardKind, LIGHT_COLORS } from '../types.js';

/**
 * UNO Show 'Em No Mercy deck composition (168 cards total).
 *
 * Total of 168 cards is confirmed by Mattel's official instruction sheet (HVW18-Eng.pdf).
 * UNVERIFIED: Mattel's HVW18-Eng.pdf does not publish an itemized per-card count table.
 * The per-card counts below are derived from community retail-deck inventories that sum
 * to exactly 168 cards (80 numbers + 64 colored actions + 24 wild actions = 168).
 */
export interface NoMercyDeckEntry {
  scope: 'perColor' | 'wild';
  kind: CardKind;
  value?: number;
  count: number;
  verified: boolean;
}

export const NO_MERCY_DECK_TABLE: readonly NoMercyDeckEntry[] = [
  // Number cards: 2 of each 0..9 per color = 2 * 10 * 4 = 80 (UNVERIFIED per-card count)
  { scope: 'perColor', kind: 'number', value: 0, count: 2, verified: false },
  { scope: 'perColor', kind: 'number', value: 1, count: 2, verified: false },
  { scope: 'perColor', kind: 'number', value: 2, count: 2, verified: false },
  { scope: 'perColor', kind: 'number', value: 3, count: 2, verified: false },
  { scope: 'perColor', kind: 'number', value: 4, count: 2, verified: false },
  { scope: 'perColor', kind: 'number', value: 5, count: 2, verified: false },
  { scope: 'perColor', kind: 'number', value: 6, count: 2, verified: false },
  { scope: 'perColor', kind: 'number', value: 7, count: 2, verified: false },
  { scope: 'perColor', kind: 'number', value: 8, count: 2, verified: false },
  { scope: 'perColor', kind: 'number', value: 9, count: 2, verified: false },

  // Colored action cards: 16 per color * 4 = 64 (UNVERIFIED per-card count)
  { scope: 'perColor', kind: 'skip', count: 3, verified: false },
  { scope: 'perColor', kind: 'reverse', count: 3, verified: false },
  { scope: 'perColor', kind: 'draw', value: 2, count: 3, verified: false },
  { scope: 'perColor', kind: 'draw', value: 4, count: 2, verified: false },
  { scope: 'perColor', kind: 'discardAll', count: 3, verified: false },
  { scope: 'perColor', kind: 'skipEveryone', count: 2, verified: false },

  // Wild action cards: 24 total (UNVERIFIED per-card count)
  { scope: 'wild', kind: 'wildReverseDraw4', value: 4, count: 8, verified: false },
  { scope: 'wild', kind: 'wildDraw', value: 6, count: 4, verified: false },
  { scope: 'wild', kind: 'wildDraw', value: 10, count: 4, verified: false },
  { scope: 'wild', kind: 'colorRoulette', count: 8, verified: false },
];

export function buildNoMercyDeck(): Card[] {
  const cards: Card[] = [];
  let id = 1;

  for (const entry of NO_MERCY_DECK_TABLE) {
    if (entry.scope === 'perColor') {
      for (const color of LIGHT_COLORS) {
        for (let i = 0; i < entry.count; i++) {
          cards.push({
            id: id++,
            light:
              entry.value !== undefined
                ? { color, kind: entry.kind, value: entry.value }
                : { color, kind: entry.kind },
          });
        }
      }
    } else {
      for (let i = 0; i < entry.count; i++) {
        cards.push({
          id: id++,
          light:
            entry.value !== undefined
              ? { color: 'wild', kind: entry.kind, value: entry.value }
              : { color: 'wild', kind: entry.kind },
        });
      }
    }
  }

  return cards;
}
