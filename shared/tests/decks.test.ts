import { describe, expect, it } from 'vitest';
import {
  buildClassicDeck,
  buildFlipDeck,
  buildNoMercyDeck,
  DARK_COLORS,
  LIGHT_COLORS,
} from '../src/index.js';

describe('Deck builders', () => {
  it('builds a 108-card Classic UNO deck with exact composition', () => {
    const deck = buildClassicDeck();
    expect(deck).toHaveLength(108);

    const ids = new Set(deck.map((c) => c.id));
    expect(ids.size).toBe(108);

    for (const color of LIGHT_COLORS) {
      const ofColor = deck.filter((c) => c.light.color === color);
      expect(ofColor).toHaveLength(25);
      expect(ofColor.filter((c) => c.light.kind === 'number' && c.light.value === 0)).toHaveLength(1);
      for (let n = 1; n <= 9; n++) {
        expect(ofColor.filter((c) => c.light.kind === 'number' && c.light.value === n)).toHaveLength(2);
      }
      expect(ofColor.filter((c) => c.light.kind === 'skip')).toHaveLength(2);
      expect(ofColor.filter((c) => c.light.kind === 'reverse')).toHaveLength(2);
      expect(ofColor.filter((c) => c.light.kind === 'draw' && c.light.value === 2)).toHaveLength(2);
    }

    expect(deck.filter((c) => c.light.kind === 'wild')).toHaveLength(4);
    expect(deck.filter((c) => c.light.kind === 'wildDraw' && c.light.value === 4)).toHaveLength(4);
  });

  it('builds a 112-card double-sided UNO Flip deck with exact light and dark faces', () => {
    const { cards } = buildFlipDeck(42);
    expect(cards).toHaveLength(112);

    // Every card has both light and dark faces
    for (const card of cards) {
      expect(card.light).toBeDefined();
      expect(card.dark).toBeDefined();
    }

    // Light side: 26 per color * 4 + 8 wilds = 112
    for (const color of LIGHT_COLORS) {
      const ofColor = cards.filter((c) => c.light.color === color);
      expect(ofColor).toHaveLength(26);
      for (let n = 1; n <= 9; n++) {
        expect(ofColor.filter((c) => c.light.kind === 'number' && c.light.value === n)).toHaveLength(2);
      }
      expect(ofColor.filter((c) => c.light.kind === 'draw' && c.light.value === 1)).toHaveLength(2);
      expect(ofColor.filter((c) => c.light.kind === 'reverse')).toHaveLength(2);
      expect(ofColor.filter((c) => c.light.kind === 'skip')).toHaveLength(2);
      expect(ofColor.filter((c) => c.light.kind === 'flip')).toHaveLength(2);
    }
    expect(cards.filter((c) => c.light.kind === 'wild')).toHaveLength(4);
    expect(cards.filter((c) => c.light.kind === 'wildDraw' && c.light.value === 2)).toHaveLength(4);

    // Dark side: 26 per color * 4 + 8 wilds = 112
    for (const color of DARK_COLORS) {
      const ofColor = cards.filter((c) => c.dark?.color === color);
      expect(ofColor).toHaveLength(26);
      for (let n = 1; n <= 9; n++) {
        expect(ofColor.filter((c) => c.dark?.kind === 'number' && c.dark?.value === n)).toHaveLength(2);
      }
      expect(ofColor.filter((c) => c.dark?.kind === 'draw' && c.dark?.value === 5)).toHaveLength(2);
      expect(ofColor.filter((c) => c.dark?.kind === 'reverse')).toHaveLength(2);
      expect(ofColor.filter((c) => c.dark?.kind === 'skipEveryone')).toHaveLength(2);
      expect(ofColor.filter((c) => c.dark?.kind === 'flip')).toHaveLength(2);
    }
    expect(cards.filter((c) => c.dark?.kind === 'wild')).toHaveLength(4);
    expect(cards.filter((c) => c.dark?.kind === 'wildDrawColor')).toHaveLength(4);
  });

  it('builds a 168-card UNO Show Em No Mercy deck', () => {
    const deck = buildNoMercyDeck();
    expect(deck).toHaveLength(168);

    const ids = new Set(deck.map((c) => c.id));
    expect(ids.size).toBe(168);

    expect(deck.filter((c) => c.light.kind === 'number')).toHaveLength(80);
    expect(deck.filter((c) => c.light.kind === 'wildReverseDraw4')).toHaveLength(8);
    expect(deck.filter((c) => c.light.kind === 'wildDraw' && c.light.value === 6)).toHaveLength(4);
    expect(deck.filter((c) => c.light.kind === 'wildDraw' && c.light.value === 10)).toHaveLength(4);
    expect(deck.filter((c) => c.light.kind === 'colorRoulette')).toHaveLength(8);
  });
});
