import { describe, expect, it } from 'vitest';
import {
  applyAction,
  autoPlayChoice,
  createGame,
  GameState,
  getLegalActions,
  Mode,
  nextInt,
  Settings,
} from '../src/index.js';

function totalCards(state: GameState): number {
  const inHands = state.players.reduce((sum, p) => sum + p.hand.length, 0);
  return inHands + state.drawPile.length + state.discardPile.length + state.setAside.length;
}

function getActiveActorId(state: GameState): string {
  if (state.phase === 'chooseColor' && state.pendingColorChoice) {
    return state.pendingColorChoice.playerId;
  }
  if (state.phase === 'chooseSwapTarget' && state.pendingSwapPlayerId) {
    return state.pendingSwapPlayerId;
  }
  if (state.phase === 'challengeWindow' && state.pendingChallenge) {
    return state.pendingChallenge.challengerId;
  }
  return state.players[state.currentPlayerIndex]!.id;
}

const EXPECTED_DECK_SIZE: Record<Mode, number> = {
  classic: 108,
  flip: 112,
  nomercy: 168,
};

describe('Fuzz tests (500 complete games per mode)', () => {
  const modes: Mode[] = ['classic', 'flip', 'nomercy'];

  for (const mode of modes) {
    it(`completes 500 randomized ${mode} games without exceptions or card leaks`, () => {
      const expectedTotal = EXPECTED_DECK_SIZE[mode];
      let fuzzRng = mode === 'classic' ? 1001 : mode === 'flip' ? 2002 : 3003;

      for (let g = 0; g < 500; g++) {
        const pStep = nextInt(fuzzRng, 5); // 0..4 -> 2..6 players
        fuzzRng = pStep.rngState;
        const numPlayers = pStep.value + 2;

        const stackStep = nextInt(fuzzRng, 3);
        fuzzRng = stackStep.rngState;
        const stackingOptions: Settings['stacking'][] = ['off', 'equalOrHigher', 'any'];

        const flagStep = nextInt(fuzzRng, 16);
        fuzzRng = flagStep.rngState;
        const flags = flagStep.value;

        const settings: Partial<Settings> = {
          targetScore: 0, // single round per fuzz game
          stacking: stackingOptions[stackStep.value]!,
          jumpIn: Boolean(flags & 1),
          sevenZero: Boolean(flags & 2),
          drawUntilPlayable: Boolean(flags & 4),
          forcePlayDrawn: Boolean(flags & 8),
        };

        const players = Array.from({ length: numPlayers }, (_, i) => ({
          id: `p${i + 1}`,
          name: `Bot ${i + 1}`,
          isBot: true,
        }));

        let state = createGame(mode, players, settings, g + 1);
        expect(totalCards(state)).toBe(expectedTotal);

        const maxTurns = 1500;
        let turns = 0;

        while (state.phase !== 'roundOver' && state.phase !== 'matchOver' && turns < maxTurns) {
          turns++;
          const actorId = getActiveActorId(state);
          const legal = getLegalActions(state, actorId);
          expect(legal.length).toBeGreaterThan(0);

          // Mix autoPlayChoice with randomized legal action selection
          const pickStep = nextInt(fuzzRng, 10);
          fuzzRng = pickStep.rngState;

          let action = autoPlayChoice(state, actorId);
          if (pickStep.value < 4) {
            // Prefer non-draw if available so random games don't stall needlessly
            const nonDraw = legal.filter((a) => a.type !== 'drawCard' && a.type !== 'passAfterDraw');
            const pool = nonDraw.length > 0 ? nonDraw : legal;
            const idxStep = nextInt(fuzzRng, pool.length);
            fuzzRng = idxStep.rngState;
            action = pool[idxStep.value]!;
          }

          expect(action).not.toBeNull();
          const res = applyAction(state, action!);
          expect(res.ok).toBe(true);
          if (!res.ok) {
            throw new Error(`Fuzz ${mode} game ${g} turn ${turns} failed: ${res.code} ${res.message}`);
          }
          state = res.state;
          expect(totalCards(state)).toBe(expectedTotal);
        }

        expect(
          state.phase === 'roundOver' || state.phase === 'matchOver',
          `${mode} game ${g} (players=${numPlayers}) did not terminate within ${maxTurns} turns`,
        ).toBe(true);
      }
    }, 30000);
  }
});
