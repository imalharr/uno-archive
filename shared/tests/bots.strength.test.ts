import { describe, expect, it } from 'vitest';
import { runArenaForMode } from '../src/bots/arena.js';
import { MODES } from '../src/types.js';

describe('Bot strength ordering (slow suite: Hard > Normal > Easy)', () => {
  for (const mode of MODES) {
    it(`Hard beats Normal beats Easy in ${mode}`, () => {
      const stats = runArenaForMode(mode, 600, 2026);
      expect(stats.wins.normal).toBeGreaterThan(stats.wins.easy);
      expect(stats.wins.hard).toBeGreaterThanOrEqual(stats.wins.normal);
      expect(stats.wins.hard).toBeGreaterThan(stats.wins.easy);
    }, 60_000);
  }
});
