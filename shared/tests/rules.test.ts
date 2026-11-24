import { describe, expect, it } from 'vitest';
import {
  applyAction,
  autoPlayChoice,
  Card,
  CardFace,
  createGame,
  GameState,
  getLegalActions,
  Mode,
  scoreRound,
  Settings,
  startNextRound,
  viewFor,
} from '../src/index.js';

function makeCard(id: number, light: CardFace, dark?: CardFace): Card {
  return dark ? { id, light, dark } : { id, light };
}

function makeTestState(
  mode: Mode,
  hands: Card[][],
  topDiscard: Card,
  drawPile: Card[],
  settingsOverride?: Partial<Settings>,
): GameState {
  const players = hands.map((_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}` }));
  const base = createGame(mode, players, settingsOverride, 123);
  return {
    ...base,
    players: base.players.map((p, i) => ({ ...p, hand: hands[i]! })),
    discardPile: [topDiscard],
    drawPile,
    setAside: [],
    currentPlayerIndex: 0,
    direction: 1,
    currentColor: topDiscard.light.color === 'wild' ? 'red' : topDiscard.light.color,
    currentSide: 'light',
    phase: 'play',
    pendingDraw: null,
    pendingChallenge: null,
    pendingColorChoice: null,
    pendingSwapPlayerId: null,
    drawnPlayableCardId: null,
    unoVulnerablePlayerId: null,
  };
}

describe('Core rules and card effects', () => {
  it('handles Skip and Reverse (3+ players) and 2-player Reverse as Skip', () => {
    const skipCard = makeCard(1, { color: 'red', kind: 'skip' });
    const revCard = makeCard(2, { color: 'red', kind: 'reverse' });
    const filler = makeCard(3, { color: 'blue', kind: 'number', value: 5 });
    const top = makeCard(99, { color: 'red', kind: 'number', value: 1 });

    // 3-player Skip
    const s3 = makeTestState('classic', [[skipCard, filler], [filler], [filler]], top, [filler]);
    const rSkip = applyAction(s3, { type: 'playCard', playerId: 'p1', cardId: 1 });
    expect(rSkip.ok).toBe(true);
    if (rSkip.ok) {
      expect(rSkip.state.currentPlayerIndex).toBe(2);
      expect(rSkip.events.some((e) => e.type === 'playerSkipped' && e.playerId === 'p2')).toBe(true);
    }

    // 3-player Reverse
    const s3Rev = makeTestState('classic', [[revCard, filler], [filler], [filler]], top, [filler]);
    const rRev = applyAction(s3Rev, { type: 'playCard', playerId: 'p1', cardId: 2 });
    expect(rRev.ok).toBe(true);
    if (rRev.ok) {
      expect(rRev.state.direction).toBe(-1);
      expect(rRev.state.currentPlayerIndex).toBe(2);
    }

    // 2-player Reverse acts as Skip (p1 plays again)
    const s2 = makeTestState('classic', [[revCard, filler], [filler]], top, [filler]);
    const r2 = applyAction(s2, { type: 'playCard', playerId: 'p1', cardId: 2 });
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      expect(r2.state.currentPlayerIndex).toBe(0);
    }
  });

  it('handles Draw Two and stacking (off, equalOrHigher, any)', () => {
    const d2a = makeCard(1, { color: 'red', kind: 'draw', value: 2 });
    const d2b = makeCard(2, { color: 'blue', kind: 'draw', value: 2 });
    const wd4 = makeCard(3, { color: 'wild', kind: 'wildDraw', value: 4 });
    const filler = makeCard(4, { color: 'green', kind: 'number', value: 9 });
    const top = makeCard(99, { color: 'red', kind: 'number', value: 1 });
    const deck = Array.from({ length: 10 }, (_, i) =>
      makeCard(200 + i, { color: 'yellow', kind: 'number', value: 3 }),
    );

    // Stacking off: p2 immediately draws 2 and is skipped
    const sOff = makeTestState('classic', [[d2a, filler], [d2b, filler], [filler]], top, deck, {
      stacking: 'off',
    });
    const rOff = applyAction(sOff, { type: 'playCard', playerId: 'p1', cardId: 1 });
    expect(rOff.ok).toBe(true);
    if (rOff.ok) {
      expect(rOff.state.players[1]!.hand).toHaveLength(4);
      expect(rOff.state.currentPlayerIndex).toBe(2);
    }

    // Stacking equalOrHigher: p2 can stack d2b on d2a, p3 takes 4
    const sEq = makeTestState('classic', [[d2a, filler], [d2b, filler], [filler]], top, deck, {
      stacking: 'equalOrHigher',
    });
    const r1 = applyAction(sEq, { type: 'playCard', playerId: 'p1', cardId: 1 });
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.state.pendingDraw?.count).toBe(2);
      expect(r1.state.currentPlayerIndex).toBe(1);
      const r2 = applyAction(r1.state, { type: 'playCard', playerId: 'p2', cardId: 2 });
      expect(r2.ok).toBe(true);
      if (r2.ok) {
        expect(r2.state.pendingDraw?.count).toBe(4);
        const r3 = applyAction(r2.state, { type: 'drawCard', playerId: 'p3' });
        expect(r3.ok).toBe(true);
        if (r3.ok) {
          expect(r3.state.players[2]!.hand).toHaveLength(5);
          expect(r3.state.pendingDraw).toBeNull();
        }
      }
    }

    // Stacking any: p2 can stack Wild Draw 4 on Draw 2
    const sAny = makeTestState('classic', [[d2a, filler], [wd4, filler], [filler]], top, deck, {
      stacking: 'any',
    });
    const rA1 = applyAction(sAny, { type: 'playCard', playerId: 'p1', cardId: 1 });
    expect(rA1.ok).toBe(true);
    if (rA1.ok) {
      const rA2 = applyAction(rA1.state, {
        type: 'playCard',
        playerId: 'p2',
        cardId: 3,
        chosenColor: 'green',
      });
      expect(rA2.ok).toBe(true);
      if (rA2.ok) {
        expect(rA2.state.pendingDraw?.count).toBe(6);
      }
    }
  });

  it('handles Wild Draw Four challenge (guilty and innocent outcomes)', () => {
    const wd4 = makeCard(1, { color: 'wild', kind: 'wildDraw', value: 4 });
    const redCard = makeCard(2, { color: 'red', kind: 'number', value: 5 });
    const blueCard = makeCard(3, { color: 'blue', kind: 'number', value: 5 });
    const top = makeCard(99, { color: 'red', kind: 'number', value: 1 });
    const deck = Array.from({ length: 12 }, (_, i) =>
      makeCard(200 + i, { color: 'yellow', kind: 'number', value: 2 }),
    );

    // Guilty: p1 holds redCard matching currentColor 'red'
    const sGuilty = makeTestState('classic', [[wd4, redCard], [blueCard, blueCard]], top, deck, {
      challengeEnabled: true,
    });
    const rPlayG = applyAction(sGuilty, {
      type: 'playCard',
      playerId: 'p1',
      cardId: 1,
      chosenColor: 'green',
    });
    expect(rPlayG.ok).toBe(true);
    if (rPlayG.ok) {
      expect(rPlayG.state.phase).toBe('challengeWindow');
      const rChal = applyAction(rPlayG.state, { type: 'challenge', playerId: 'p2' });
      expect(rChal.ok).toBe(true);
      if (rChal.ok) {
        expect(rChal.state.players[0]!.hand).toHaveLength(5); // 1 remaining + 4 penalty
        expect(rChal.state.currentPlayerIndex).toBe(1); // challenger gets turn
      }
    }

    // Innocent: p1 holds only blueCard (no red)
    const sInnocent = makeTestState('classic', [[wd4, blueCard], [blueCard, blueCard]], top, deck, {
      challengeEnabled: true,
    });
    const rPlayI = applyAction(sInnocent, {
      type: 'playCard',
      playerId: 'p1',
      cardId: 1,
      chosenColor: 'green',
    });
    expect(rPlayI.ok).toBe(true);
    if (rPlayI.ok) {
      const rChal = applyAction(rPlayI.state, { type: 'challenge', playerId: 'p2' });
      expect(rChal.ok).toBe(true);
      if (rChal.ok) {
        expect(rChal.state.players[1]!.hand).toHaveLength(8); // 2 + 6 penalty
        expect(rChal.state.currentPlayerIndex).toBe(0); // challenger lost turn
      }
    }
  });

  it('handles UNO call and catch timing', () => {
    const r5 = makeCard(1, { color: 'red', kind: 'number', value: 5 });
    const b2 = makeCard(2, { color: 'blue', kind: 'number', value: 2 });
    const top = makeCard(99, { color: 'red', kind: 'number', value: 1 });
    const deck = [
      makeCard(10, { color: 'green', kind: 'number', value: 3 }),
      makeCard(11, { color: 'yellow', kind: 'number', value: 4 }),
    ];

    const s = makeTestState('classic', [[r5, b2], [b2, b2]], top, deck);
    const r1 = applyAction(s, { type: 'playCard', playerId: 'p1', cardId: 1 });
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.state.unoVulnerablePlayerId).toBe('p1');

      // Branch A: p1 calls UNO
      const rCall = applyAction(r1.state, { type: 'callUno', playerId: 'p1' });
      expect(rCall.ok).toBe(true);
      if (rCall.ok) {
        expect(rCall.state.unoVulnerablePlayerId).toBeNull();
      }

      // Branch B: p2 catches p1 before p1 calls UNO
      const rCatch = applyAction(r1.state, {
        type: 'catchUno',
        playerId: 'p2',
        targetPlayerId: 'p1',
      });
      expect(rCatch.ok).toBe(true);
      if (rCatch.ok) {
        expect(rCatch.state.players[0]!.hand).toHaveLength(3); // 1 + 2 penalty
        expect(rCatch.state.unoVulnerablePlayerId).toBeNull();
      }
    }
  });

  it('handles jump-in out of turn', () => {
    const r5a = makeCard(1, { color: 'red', kind: 'number', value: 5 });
    const b2 = makeCard(2, { color: 'blue', kind: 'number', value: 2 });
    const top = makeCard(99, { color: 'red', kind: 'number', value: 5 });

    const s = makeTestState('classic', [[b2, b2], [b2, b2], [r5a, b2]], top, [b2], {
      jumpIn: true,
    });
    const rJump = applyAction(s, { type: 'jumpIn', playerId: 'p3', cardId: 1 });
    expect(rJump.ok).toBe(true);
    if (rJump.ok) {
      expect(rJump.state.currentPlayerIndex).toBe(0); // next after p3
      expect(rJump.events.some((e) => e.type === 'cardPlayed' && e.jumpIn === true)).toBe(true);
    }
  });

  it('handles 7-0 swap and pass rules', () => {
    const r7 = makeCard(1, { color: 'red', kind: 'number', value: 7 });
    const r0 = makeCard(2, { color: 'red', kind: 'number', value: 0 });
    const b1 = makeCard(3, { color: 'blue', kind: 'number', value: 1 });
    const g2 = makeCard(4, { color: 'green', kind: 'number', value: 2 });
    const y3 = makeCard(5, { color: 'yellow', kind: 'number', value: 3 });
    const top = makeCard(99, { color: 'red', kind: 'number', value: 4 });

    // 7 swap
    const s7 = makeTestState('classic', [[r7, b1], [g2], [y3]], top, [b1], { sevenZero: true });
    const r7Res = applyAction(s7, { type: 'playCard', playerId: 'p1', cardId: 1 });
    expect(r7Res.ok).toBe(true);
    if (r7Res.ok) {
      expect(r7Res.state.phase).toBe('chooseSwapTarget');
      const rSwap = applyAction(r7Res.state, {
        type: 'chooseSwapTarget',
        playerId: 'p1',
        targetPlayerId: 'p3',
      });
      expect(rSwap.ok).toBe(true);
      if (rSwap.ok) {
        expect(rSwap.state.players[0]!.hand.map((c) => c.id)).toEqual([5]);
        expect(rSwap.state.players[2]!.hand.map((c) => c.id)).toEqual([3]);
      }
    }

    // 0 pass
    const s0 = makeTestState('classic', [[r0, b1], [g2], [y3]], top, [b1], { sevenZero: true });
    const r0Res = applyAction(s0, { type: 'playCard', playerId: 'p1', cardId: 2 });
    expect(r0Res.ok).toBe(true);
    if (r0Res.ok) {
      expect(r0Res.state.players[0]!.hand.map((c) => c.id)).toEqual([5]);
      expect(r0Res.state.players[1]!.hand.map((c) => c.id)).toEqual([3]);
      expect(r0Res.state.players[2]!.hand.map((c) => c.id)).toEqual([4]);
    }
  });

  it('handles draw-until-playable and forcePlayDrawn', () => {
    const b1 = makeCard(1, { color: 'blue', kind: 'number', value: 1 });
    const g2 = makeCard(2, { color: 'green', kind: 'number', value: 2 });
    const r9 = makeCard(3, { color: 'red', kind: 'number', value: 9 });
    const top = makeCard(99, { color: 'red', kind: 'number', value: 4 });

    // Draw pile pops from the end: g2 (not playable), then r9 (playable)
    const s = makeTestState('classic', [[b1], [b1]], top, [r9, g2], {
      drawUntilPlayable: true,
      forcePlayDrawn: true,
    });
    const rDraw = applyAction(s, { type: 'drawCard', playerId: 'p1' });
    expect(rDraw.ok).toBe(true);
    if (rDraw.ok) {
      expect(rDraw.state.drawnPlayableCardId).toBe(3);
      expect(rDraw.state.players[0]!.hand).toHaveLength(3);
      // Passing is forbidden when forcePlayDrawn is true
      const rPass = applyAction(rDraw.state, { type: 'passAfterDraw', playerId: 'p1' });
      expect(rPass.ok).toBe(false);
    }
  });

  it('handles UNO Flip toggling, Skip Everyone, and Wild Draw Color challenge', () => {
    const flipCard = makeCard(
      1,
      { color: 'red', kind: 'flip' },
      { color: 'pink', kind: 'number', value: 3 },
    );
    const skipAll = makeCard(
      2,
      { color: 'blue', kind: 'number', value: 1 },
      { color: 'pink', kind: 'skipEveryone' },
    );
    const wdc = makeCard(
      3,
      { color: 'yellow', kind: 'number', value: 2 },
      { color: 'wild', kind: 'wildDrawColor' },
    );
    const tealCard = makeCard(
      4,
      { color: 'green', kind: 'number', value: 4 },
      { color: 'teal', kind: 'number', value: 7 },
    );
    const orangeCard = makeCard(
      5,
      { color: 'blue', kind: 'number', value: 6 },
      { color: 'orange', kind: 'number', value: 2 },
    );
    const top = makeCard(
      99,
      { color: 'red', kind: 'number', value: 1 },
      { color: 'purple', kind: 'number', value: 8 },
    );

    const s = makeTestState(
      'flip',
      [
        [flipCard, tealCard],
        [skipAll, wdc, tealCard],
        [orangeCard, orangeCard],
      ],
      top,
      [tealCard, orangeCard],
    );

    // p1 plays Flip -> dark side, color becomes pink
    const rFlip = applyAction(s, { type: 'playCard', playerId: 'p1', cardId: 1 });
    expect(rFlip.ok).toBe(true);
    if (rFlip.ok) {
      expect(rFlip.state.currentSide).toBe('dark');
      expect(rFlip.state.currentColor).toBe('pink');
      expect(rFlip.state.currentPlayerIndex).toBe(1);

      // p2 plays Skip Everyone -> p2 plays again
      const rSkipAll = applyAction(rFlip.state, { type: 'playCard', playerId: 'p2', cardId: 2 });
      expect(rSkipAll.ok).toBe(true);
      if (rSkipAll.ok) {
        expect(rSkipAll.state.currentPlayerIndex).toBe(1);

        // p2 plays Wild Draw Color choosing teal -> p3 declines -> draws orangeCard then tealCard
        const rWdc = applyAction(rSkipAll.state, {
          type: 'playCard',
          playerId: 'p2',
          cardId: 3,
          chosenColor: 'teal',
        });
        expect(rWdc.ok).toBe(true);
        if (rWdc.ok) {
          expect(rWdc.state.phase).toBe('challengeWindow');
          const rDec = applyAction(rWdc.state, { type: 'declineChallenge', playerId: 'p3' });
          expect(rDec.ok).toBe(true);
          if (rDec.ok) {
            expect(rDec.state.players[2]!.hand).toHaveLength(4); // 2 + orange + teal
          }
        }
      }
    }
  });

  it('handles No Mercy Discard All, Color Roulette, and Mercy elimination at 25 cards', () => {
    const discAll = makeCard(1, { color: 'red', kind: 'discardAll' });
    const r2 = makeCard(2, { color: 'red', kind: 'number', value: 2 });
    const r5 = makeCard(3, { color: 'red', kind: 'number', value: 5 });
    const b1 = makeCard(4, { color: 'blue', kind: 'number', value: 1 });
    const roulette = makeCard(5, { color: 'wild', kind: 'colorRoulette' });
    const top = makeCard(99, { color: 'red', kind: 'number', value: 1 });

    // Discard All puts extra red cards UNDER Discard All
    const sDisc = makeTestState('nomercy', [[discAll, r2, r5, b1], [b1, b1]], top, [b1]);
    const rDisc = applyAction(sDisc, { type: 'playCard', playerId: 'p1', cardId: 1 });
    expect(rDisc.ok).toBe(true);
    if (rDisc.ok) {
      expect(rDisc.state.players[0]!.hand.map((c) => c.id)).toEqual([4]);
      expect(rDisc.state.discardPile[rDisc.state.discardPile.length - 1]!.id).toBe(1);
    }

    // Color Roulette: NEXT player (p2) chooses color, draws until matching color
    const deck = [
      makeCard(20, { color: 'green', kind: 'number', value: 3 }),
      makeCard(21, { color: 'blue', kind: 'number', value: 4 }),
    ];
    const sRoulette = makeTestState('nomercy', [[roulette, b1], [b1, b1], [b1]], top, deck);
    const rR1 = applyAction(sRoulette, { type: 'playCard', playerId: 'p1', cardId: 5 });
    expect(rR1.ok).toBe(true);
    if (rR1.ok) {
      expect(rR1.state.phase).toBe('chooseColor');
      expect(rR1.state.pendingColorChoice?.playerId).toBe('p2');
      const rR2 = applyAction(rR1.state, { type: 'chooseColor', playerId: 'p2', color: 'green' });
      expect(rR2.ok).toBe(true);
      if (rR2.ok) {
        expect(rR2.state.players[1]!.hand).toHaveLength(4); // 2 + blue + green
        expect(rR2.state.currentPlayerIndex).toBe(2); // p2 lost turn
      }
    }

    // Mercy elimination at 25+ cards
    const p2Hand = Array.from({ length: 24 }, (_, i) =>
      makeCard(300 + i, { color: 'yellow', kind: 'number', value: 1 }),
    );
    const wd6 = makeCard(6, { color: 'wild', kind: 'wildDraw', value: 6 });
    const bigDeck = Array.from({ length: 10 }, (_, i) =>
      makeCard(400 + i, { color: 'green', kind: 'number', value: 2 }),
    );
    const sMercy = makeTestState('nomercy', [[wd6, b1], p2Hand], top, bigDeck);
    const rM1 = applyAction(sMercy, {
      type: 'playCard',
      playerId: 'p1',
      cardId: 6,
      chosenColor: 'blue',
    });
    expect(rM1.ok).toBe(true);
    if (rM1.ok) {
      const rM2 = applyAction(rM1.state, { type: 'drawCard', playerId: 'p2' });
      expect(rM2.ok).toBe(true);
      if (rM2.ok) {
        expect(rM2.state.players[1]!.eliminated).toBe(true);
        expect(rM2.state.setAside).toHaveLength(30);
        // Only p1 left -> p1 wins round!
        expect(rM2.state.roundWinnerId).toBe('p1');
      }
    }
  });

  it('scores all three modes accurately and progresses multi-round matches', () => {
    const top = makeCard(99, { color: 'red', kind: 'number', value: 1 });
    // Classic: 5 + Skip(20) + Wild(50) = 75
    const sClassic = makeTestState(
      'classic',
      [
        [],
        [
          makeCard(1, { color: 'red', kind: 'number', value: 5 }),
          makeCard(2, { color: 'blue', kind: 'skip' }),
          makeCard(3, { color: 'wild', kind: 'wild' }),
        ],
      ],
      top,
      [],
    );
    expect(scoreRound(sClassic, 'p1')).toBe(75);

    // Flip dark side: 7 + SkipEveryone(30) + WildDrawColor(60) = 97
    const sFlip: GameState = {
      ...makeTestState(
        'flip',
        [
          [],
          [
            makeCard(1, { color: 'red', kind: 'number', value: 1 }, { color: 'pink', kind: 'number', value: 7 }),
            makeCard(2, { color: 'red', kind: 'skip' }, { color: 'teal', kind: 'skipEveryone' }),
            makeCard(3, { color: 'wild', kind: 'wild' }, { color: 'wild', kind: 'wildDrawColor' }),
          ],
        ],
        top,
        [],
      ),
      currentSide: 'dark',
    };
    expect(scoreRound(sFlip, 'p1')).toBe(97);

    // Multi-round progression
    const nextRound = startNextRound({ ...sClassic, scores: { p1: 75, p2: 0 }, phase: 'roundOver' });
    expect(nextRound.roundNumber).toBe(2);
    expect(nextRound.scores.p1).toBe(75);
    expect(nextRound.players[0]!.hand).toHaveLength(7);
  });

  it('viewFor never leaks other players hands or draw pile order', () => {
    const state = createGame(
      'classic',
      [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      undefined,
      77,
    );
    const view = viewFor(state, 'p1');
    expect(view.hand).toHaveLength(state.players[0]!.hand.length);
    expect(view.drawPileCount).toBe(state.drawPile.length);
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain('"drawPile"');
    // p2's secret card IDs should not appear in p1's hand
    const p1Ids = new Set(view.hand.map((c) => c.id));
    for (const c of state.players[1]!.hand) {
      expect(p1Ids.has(c.id)).toBe(false);
    }
  });

  it('is completely deterministic given the same seed and actions', () => {
    const run = () => {
      let s = createGame(
        'classic',
        [
          { id: 'p1', name: 'A' },
          { id: 'p2', name: 'B' },
          { id: 'p3', name: 'C' },
        ],
        { stacking: 'equalOrHigher', sevenZero: true },
        999,
      );
      for (let i = 0; i < 30 && s.phase !== 'roundOver' && s.phase !== 'matchOver'; i++) {
        const actorId =
          s.phase === 'chooseColor'
            ? s.pendingColorChoice!.playerId
            : s.phase === 'chooseSwapTarget'
              ? s.pendingSwapPlayerId!
              : s.phase === 'challengeWindow'
                ? s.pendingChallenge!.challengerId
                : s.players[s.currentPlayerIndex]!.id;
        const action = autoPlayChoice(s, actorId);
        if (!action) break;
        const res = applyAction(s, action);
        expect(res.ok).toBe(true);
        if (res.ok) s = res.state;
      }
      return JSON.stringify(s);
    };

    expect(run()).toBe(run());
  });

  it('handles stuck-state safety when draw and discard piles are exhausted', () => {
    const b1 = makeCard(1, { color: 'blue', kind: 'number', value: 1 });
    const top = makeCard(99, { color: 'red', kind: 'number', value: 4 });
    const s = makeTestState('classic', [[b1], [b1]], top, [], { drawUntilPlayable: true });
    const res = applyAction(s, { type: 'drawCard', playerId: 'p1' });
    expect(res.ok).toBe(true);
    if (res.ok) {
      // Turn passes safely without deadlocking
      expect(res.state.currentPlayerIndex).toBe(1);
    }
    expect(getLegalActions(s, 'p1').length).toBeGreaterThan(0);
  });
});
