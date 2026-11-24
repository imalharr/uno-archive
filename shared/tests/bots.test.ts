import { describe, expect, it } from 'vitest';
import {
  applyAction,
  BotDifficulty,
  buildBotObservation,
  Card,
  chooseAfkAction,
  chooseBotAction,
  createBotMemory,
  createGame,
  GameState,
  Mode,
  nextInt,
  Settings,
  updateBotMemory,
  viewFor,
} from '../src/index.js';

function totalCards(state: GameState): number {
  return (
    state.players.reduce((s, p) => s + p.hand.length, 0) +
    state.drawPile.length +
    state.discardPile.length +
    state.setAside.length
  );
}

function getActorId(state: GameState): string {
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

describe('Bot brain unit & legality fuzz tests', () => {
  it('never peeks: permuting hidden hands, drawPile, or Flip back faces yields identical decision', () => {
    const state = createGame(
      'flip',
      [
        { id: 'b1', name: 'Bot1', isBot: true },
        { id: 'b2', name: 'Bot2', isBot: true },
        { id: 'b3', name: 'Bot3', isBot: true },
      ],
      undefined,
      777,
    );

    const mem = createBotMemory();
    const obs1 = buildBotObservation(viewFor(state, 'b1'));
    const dec1 = chooseBotAction(obs1, mem, 'hard', 12345);

    // Permute hidden info: reverse drawPile, swap b2/b3 hands, mutate b1's hidden dark faces
    const permuted: GameState = {
      ...state,
      drawPile: state.drawPile.slice().reverse(),
      players: state.players.map((p, idx) => {
        if (idx === 0) {
          return {
            ...p,
            hand: p.hand.map((c) => ({
              ...c,
              dark: { color: 'purple', kind: 'number', value: 9 },
            })),
          };
        }
        if (idx === 1) return { ...p, hand: state.players[2]!.hand };
        return { ...p, hand: state.players[1]!.hand };
      }),
    };

    const obs2 = buildBotObservation(viewFor(permuted, 'b1'));
    const dec2 = chooseBotAction(obs2, mem, 'hard', 12345);
    expect(dec2.action).toEqual(dec1.action);
  });

  it('is deterministic and runs in under 5ms on a 25-card hand (Hard)', () => {
    const base = createGame(
      'nomercy',
      [
        { id: 'b1', name: 'Bot1', isBot: true },
        { id: 'b2', name: 'Bot2', isBot: true },
      ],
      undefined,
      42,
    );
    const bigHand: Card[] = base.drawPile.slice(0, 25);
    const state: GameState = {
      ...base,
      players: [
        { ...base.players[0]!, hand: bigHand },
        base.players[1]!,
      ],
      drawPile: base.drawPile.slice(25),
      currentPlayerIndex: 0,
      phase: 'play',
    };

    const obs = buildBotObservation(viewFor(state, 'b1'));
    const mem = createBotMemory();

    const t0 = performance.now();
    const d1 = chooseBotAction(obs, mem, 'hard', 999);
    const elapsed = performance.now() - t0;
    const d2 = chooseBotAction(obs, mem, 'hard', 999);

    expect(d1.action).toEqual(d2.action);
    expect(elapsed).toBeLessThan(5);
  });

  it('handles per-situation decisions: Discard All, 7-swap target, challenge extremes, and AFK safety', () => {
    const base = createGame(
      'nomercy',
      [
        { id: 'b1', name: 'Bot1', isBot: true },
        { id: 'b2', name: 'Bot2', isBot: true },
        { id: 'b3', name: 'Bot3', isBot: true },
      ],
      undefined,
      55,
    );

    // 1. Discard All preferred when holding multiple matching-color cards
    const sDisc: GameState = {
      ...base,
      currentPlayerIndex: 0,
      currentColor: 'red',
      phase: 'play',
      players: [
        {
          ...base.players[0]!,
          hand: [
            { id: 1, light: { color: 'red', kind: 'number', value: 2 } },
            { id: 2, light: { color: 'red', kind: 'number', value: 4 } },
            { id: 3, light: { color: 'red', kind: 'number', value: 6 } },
            { id: 4, light: { color: 'red', kind: 'discardAll' } },
          ],
        },
        base.players[1]!,
        base.players[2]!,
      ],
    };
    const dDisc = chooseBotAction(buildBotObservation(viewFor(sDisc, 'b1')), createBotMemory(), 'hard', 1);
    expect(dDisc.action).toEqual({ type: 'playCard', playerId: 'b1', cardId: 4 });

    // 2. 7-swap picks smallest opponent hand
    const sSwap: GameState = {
      ...base,
      phase: 'chooseSwapTarget',
      pendingSwapPlayerId: 'b1',
      players: [
        base.players[0]!,
        { ...base.players[1]!, hand: base.players[1]!.hand.slice(0, 6) },
        { ...base.players[2]!, hand: base.players[2]!.hand.slice(0, 1) },
      ],
    };
    const dSwap = chooseBotAction(buildBotObservation(viewFor(sSwap, 'b1')), createBotMemory(), 'normal', 1);
    expect(dSwap.action).toEqual({ type: 'chooseSwapTarget', playerId: 'b1', targetPlayerId: 'b3' });

    // 3. Challenge window: Hard challenges when offender has a huge hand (high P(guilty))
    const sChalHigh: GameState = {
      ...base,
      mode: 'classic',
      phase: 'challengeWindow',
      pendingChallenge: {
        offenderId: 'b2',
        challengerId: 'b1',
        cardKind: 'wildDraw',
        chosenColor: 'blue',
        previousColor: 'red',
        offenderHadMatchingColor: true,
        drawCount: 4,
      },
      players: [
        base.players[0]!,
        { ...base.players[1]!, hand: base.drawPile.slice(0, 10) },
        base.players[2]!,
      ],
    };
    const dChal = chooseBotAction(buildBotObservation(viewFor(sChalHigh, 'b1')), createBotMemory(), 'hard', 1);
    expect(dChal.action).toEqual({ type: 'challenge', playerId: 'b1' });

    // 4. AFK autopilot always calls UNO
    const sUno: GameState = {
      ...base,
      unoVulnerablePlayerId: 'b1',
      phase: 'play',
    };
    const dAfk = chooseAfkAction(buildBotObservation(viewFor(sUno, 'b1')), createBotMemory(), 1);
    expect(dAfk.action).toEqual({ type: 'callUno', playerId: 'b1' });
  });

  const modes: Mode[] = ['classic', 'flip', 'nomercy'];
  const expectedCounts: Record<Mode, number> = { classic: 108, flip: 112, nomercy: 168 };

  for (const mode of modes) {
    it(`legality fuzz: 300 randomized ${mode} games using only the bot brain`, () => {
      let rng = mode === 'classic' ? 401 : mode === 'flip' ? 502 : 603;
      const diffs: BotDifficulty[] = ['easy', 'normal', 'hard'];
      const stackOpts: Settings['stacking'][] = ['off', 'equalOrHigher', 'any'];
      let fallbacks = 0;

      for (let g = 0; g < 300; g++) {
        const sStep = nextInt(rng, 3);
        rng = sStep.rngState;
        const fStep = nextInt(rng, 16);
        rng = fStep.rngState;

        const players = [
          { id: 'b1', name: 'E', isBot: true },
          { id: 'b2', name: 'N', isBot: true },
          { id: 'b3', name: 'H', isBot: true },
        ];
        const memories = new Map(players.map((p) => [p.id, createBotMemory()]));

        let state = createGame(
          mode,
          players,
          {
            targetScore: 0,
            stacking: stackOpts[sStep.value]!,
            jumpIn: Boolean(fStep.value & 1),
            sevenZero: Boolean(fStep.value & 2),
            drawUntilPlayable: Boolean(fStep.value & 4),
            forcePlayDrawn: Boolean(fStep.value & 8),
          },
          g + 1,
        );

        let turns = 0;
        while (state.phase !== 'roundOver' && state.phase !== 'matchOver' && turns < 1500) {
          turns++;
          const actorId = getActorId(state);
          const diff = diffs[players.findIndex((p) => p.id === actorId)]!;
          const obs = buildBotObservation(viewFor(state, actorId));
          const dec = chooseBotAction(obs, memories.get(actorId)!, diff, rng);
          rng = dec.rngState;
          if (dec.usedFallback) fallbacks++;
          expect(dec.action).not.toBeNull();

          const res = applyAction(state, dec.action!);
          expect(res.ok).toBe(true);
          if (!res.ok) throw new Error(`Bot illegal action in ${mode} game ${g}: ${res.message}`);
          state = res.state;
          expect(totalCards(state)).toBe(expectedCounts[mode]);

          for (const p of players) {
            memories.set(
              p.id,
              updateBotMemory(memories.get(p.id)!, res.events, { currentColor: state.currentColor }),
            );
          }
        }

        expect(state.phase === 'roundOver' || state.phase === 'matchOver').toBe(true);
      }

      expect(fallbacks).toBe(0);
    }, 30_000);
  }
});
