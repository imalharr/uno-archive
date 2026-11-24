import { buildClassicDeck } from './decks/classic.js';
import { buildFlipDeck } from './decks/flip.js';
import { buildNoMercyDeck } from './decks/nomercy.js';
import { normalizeSeed, shuffle } from './rng.js';
import {
  drawCardsFromPile,
  getActiveFace,
  getActivePlayerCount,
  getDrawValue,
  getNextActivePlayerIndex,
  getTopDiscard,
  getValidColors,
  isCardPlayable,
  isCardStackable,
  isJumpInMatch,
  isValidColorForState,
  resolveSettings,
} from './rules.js';
import { isMatchWon, scoreRound } from './scoring.js';
import {
  Action,
  ActionError,
  ActionResult,
  ActiveColor,
  Card,
  GameEvent,
  GameState,
  GameView,
  Mode,
  PendingChallenge,
  PendingColorChoice,
  PlayerConfig,
  PlayerState,
  Settings,
  Side,
} from './types.js';

function err(code: ActionError['code'], message: string): ActionError {
  return { ok: false, code, message };
}

function buildDeckForMode(mode: Mode, rngState: number): { cards: Card[]; rngState: number } {
  if (mode === 'classic') {
    return { cards: buildClassicDeck(), rngState };
  }
  if (mode === 'flip') {
    return buildFlipDeck(rngState);
  }
  return { cards: buildNoMercyDeck(), rngState };
}

function isFirstDiscardForbidden(mode: Mode, card: Card): boolean {
  const face = card.light;
  if (mode === 'classic') {
    return face.kind === 'wildDraw';
  }
  if (mode === 'flip') {
    return face.kind === 'wildDraw';
  }
  // No Mercy: reshuffle any wild card as the starting discard
  return face.color === 'wild';
}

function createRoundState(
  mode: Mode,
  playerConfigs: readonly PlayerConfig[],
  settings: Settings,
  seed: number,
  scores: Record<string, number>,
  roundHistory: GameState['roundHistory'],
  roundNumber: number,
): GameState {
  let rngState = normalizeSeed(seed);
  const built = buildDeckForMode(mode, rngState);
  rngState = built.rngState;

  const shuffled = shuffle(built.cards, rngState);
  let drawPile = shuffled.items;
  rngState = shuffled.rngState;

  const players: PlayerState[] = playerConfigs.map((cfg) => ({
    id: cfg.id,
    name: cfg.name,
    hand: [],
    isBot: cfg.isBot ?? false,
    afk: cfg.afk ?? false,
    eliminated: false,
    connected: cfg.connected ?? true,
  }));

  // Deal starting hands
  for (let c = 0; c < settings.startingHand; c++) {
    for (const p of players) {
      const card = drawPile.pop();
      if (card) {
        p.hand.push(card);
      }
    }
  }

  // Flip first discard card, reshuffling forbidden starting cards back into drawPile
  let firstCard: Card | undefined;
  let guard = 0;
  while (drawPile.length > 0 && guard < 200) {
    guard++;
    const candidate = drawPile.pop()!;
    if (isFirstDiscardForbidden(mode, candidate)) {
      drawPile.unshift(candidate);
      const reshuffled = shuffle(drawPile, rngState);
      drawPile = reshuffled.items;
      rngState = reshuffled.rngState;
    } else {
      firstCard = candidate;
      break;
    }
  }
  if (!firstCard && drawPile.length > 0) {
    firstCard = drawPile.pop()!;
  }

  const discardPile: Card[] = firstCard ? [firstCard] : [];
  let currentSide: Side = 'light';
  let direction: 1 | -1 = 1;
  let currentPlayerIndex = 0;
  let currentColor: ActiveColor = 'red';
  let phase: GameState['phase'] = 'play';
  let pendingColorChoice: PendingColorChoice | null = null;
  let pendingDraw: GameState['pendingDraw'] = null;

  if (firstCard) {
    const face = getActiveFace(firstCard, currentSide);
    if (face.color !== 'wild') {
      currentColor = face.color;
    } else {
      // Regular Wild as first discard: first player chooses color
      phase = 'chooseColor';
      pendingColorChoice = {
        playerId: players[0]!.id,
        reason: 'firstCard',
        playedByPlayerId: players[0]!.id,
        cardKind: face.kind,
        previousColor: 'red',
        offenderHadMatchingColor: false,
        drawCount: 0,
      };
    }

    // Apply simple first-card action effects cleanly
    if (face.kind === 'skip') {
      currentPlayerIndex = getNextActivePlayerIndex(players, 0, direction, 1);
    } else if (face.kind === 'reverse') {
      if (players.length === 2) {
        currentPlayerIndex = getNextActivePlayerIndex(players, 0, direction, 1);
      } else {
        direction = -1;
        currentPlayerIndex = getNextActivePlayerIndex(players, 0, direction, 1);
      }
    } else if (face.kind === 'draw' && (face.value ?? 0) > 0) {
      const val = face.value!;
      if (settings.stacking !== 'off') {
        pendingDraw = { count: val, minValue: val, sourceKind: 'draw' };
      } else {
        const res = drawCardsFromPile(drawPile, discardPile, [], val, rngState);
        drawPile = res.drawPile;
        rngState = res.rngState;
        players[0]!.hand.push(...res.drawn);
        currentPlayerIndex = getNextActivePlayerIndex(players, 0, direction, 1);
      }
    } else if (face.kind === 'flip' && mode === 'flip') {
      currentSide = 'dark';
      const darkFace = getActiveFace(firstCard, 'dark');
      if (darkFace.color !== 'wild') {
        currentColor = darkFace.color;
      } else {
        currentColor = 'pink';
        phase = 'chooseColor';
        pendingColorChoice = {
          playerId: players[0]!.id,
          reason: 'firstCard',
          playedByPlayerId: players[0]!.id,
          cardKind: darkFace.kind,
          previousColor: 'pink',
          offenderHadMatchingColor: false,
          drawCount: 0,
        };
      }
    }
  }

  return {
    mode,
    settings,
    players,
    drawPile,
    discardPile,
    setAside: [],
    direction,
    currentPlayerIndex,
    currentColor,
    currentSide,
    pendingDraw,
    pendingChallenge: null,
    pendingColorChoice,
    pendingSwapPlayerId: null,
    phase,
    drawnPlayableCardId: null,
    unoVulnerablePlayerId: null,
    scores,
    roundHistory,
    roundNumber,
    roundWinnerId: null,
    matchWinnerId: null,
    rngState,
  };
}

export function createGame(
  mode: Mode,
  playerConfigs: readonly PlayerConfig[],
  partialSettings?: Partial<Settings>,
  seed = 1,
): GameState {
  if (playerConfigs.length < 2 || playerConfigs.length > 10) {
    throw new Error(`UNO requires 2 to 10 players, received ${playerConfigs.length}`);
  }
  const settings = resolveSettings(mode, partialSettings);
  const scores: Record<string, number> = {};
  for (const p of playerConfigs) {
    scores[p.id] = 0;
  }
  return createRoundState(mode, playerConfigs, settings, seed, scores, [], 1);
}

export function startNextRound(state: GameState, seed?: number): GameState {
  if (state.phase === 'matchOver') {
    return state;
  }
  const nextSeed = seed ?? ((state.rngState + state.roundNumber * 2654435761) >>> 0);
  const configs: PlayerConfig[] = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    isBot: p.isBot,
    afk: p.afk,
    connected: p.connected,
  }));
  return createRoundState(
    state.mode,
    configs,
    state.settings,
    nextSeed,
    { ...state.scores },
    state.roundHistory.slice(),
    state.roundNumber + 1,
  );
}

function finalizeRound(state: GameState, winnerId: string, events: GameEvent[]): GameState {
  const points = scoreRound(state, winnerId);
  const newScores: Record<string, number> = {
    ...state.scores,
    [winnerId]: (state.scores[winnerId] ?? 0) + points,
  };
  const winnerTotal = newScores[winnerId]!;
  const matchWon = isMatchWon(state, winnerId, winnerTotal);

  events.push({
    type: 'roundOver',
    round: state.roundNumber,
    winnerId,
    points,
  });

  if (matchWon) {
    events.push({
      type: 'matchOver',
      winnerId,
      scores: newScores,
    });
  }

  return {
    ...state,
    phase: matchWon ? 'matchOver' : 'roundOver',
    pendingDraw: null,
    pendingChallenge: null,
    pendingColorChoice: null,
    pendingSwapPlayerId: null,
    drawnPlayableCardId: null,
    unoVulnerablePlayerId: null,
    scores: newScores,
    roundHistory: [
      ...state.roundHistory,
      {
        round: state.roundNumber,
        winnerId,
        pointsAwarded: points,
        totalsAfterRound: newScores,
      },
    ],
    roundWinnerId: winnerId,
    matchWinnerId: matchWon ? winnerId : null,
  };
}

function checkMercyElimination(
  state: GameState,
  playerIndex: number,
  events: GameEvent[],
): GameState {
  if (state.mode !== 'nomercy') return state;
  const player = state.players[playerIndex];
  if (!player || player.eliminated) return state;
  if (player.hand.length < state.settings.mercyLimit) return state;

  const eliminatedHand = player.hand.slice();
  const updatedPlayers = state.players.map((p, i) =>
    i === playerIndex ? { ...p, hand: [], eliminated: true } : p,
  );

  events.push({
    type: 'playerEliminated',
    playerId: player.id,
    cardCount: eliminatedHand.length,
  });

  let nextState: GameState = {
    ...state,
    players: updatedPlayers,
    setAside: [...state.setAside, ...eliminatedHand],
    unoVulnerablePlayerId:
      state.unoVulnerablePlayerId === player.id ? null : state.unoVulnerablePlayerId,
  };

  if (getActivePlayerCount(updatedPlayers) === 1) {
    const survivor = updatedPlayers.find((p) => !p.eliminated)!;
    nextState = finalizeRound(nextState, survivor.id, events);
  }

  return nextState;
}

function drawUntilColor(
  state: GameState,
  targetIndex: number,
  targetColor: ActiveColor,
  extraCards: number,
  reason: string,
  events: GameEvent[],
): { state: GameState; totalDrawn: number } {
  let drawPile = state.drawPile;
  let discardPile = state.discardPile;
  let setAside = state.setAside;
  let rngState = state.rngState;
  const drawnCards: Card[] = [];

  // Draw one at a time until a card of targetColor is revealed or deck is exhausted
  let guard = 0;
  while (guard < 300) {
    guard++;
    const step = drawCardsFromPile(drawPile, discardPile, setAside, 1, rngState);
    drawPile = step.drawPile;
    discardPile = step.discardPile;
    setAside = step.setAside;
    rngState = step.rngState;
    if (step.reshuffledCount > 0) {
      events.push({ type: 'reshuffled', count: step.reshuffledCount });
    }
    if (step.drawn.length === 0) break;
    const card = step.drawn[0]!;
    drawnCards.push(card);
    const face = getActiveFace(card, state.currentSide);
    if (face.color === targetColor) {
      break;
    }
  }

  if (extraCards > 0) {
    const extra = drawCardsFromPile(drawPile, discardPile, setAside, extraCards, rngState);
    drawPile = extra.drawPile;
    discardPile = extra.discardPile;
    setAside = extra.setAside;
    rngState = extra.rngState;
    if (extra.reshuffledCount > 0) {
      events.push({ type: 'reshuffled', count: extra.reshuffledCount });
    }
    drawnCards.push(...extra.drawn);
  }

  const targetPlayer = state.players[targetIndex]!;
  const updatedPlayers = state.players.map((p, i) =>
    i === targetIndex ? { ...p, hand: [...p.hand, ...drawnCards] } : p,
  );

  if (drawnCards.length > 0) {
    events.push({
      type: 'cardsDrawn',
      playerId: targetPlayer.id,
      count: drawnCards.length,
      reason,
    });
  }

  let nextState: GameState = {
    ...state,
    players: updatedPlayers,
    drawPile,
    discardPile,
    setAside,
    rngState,
    unoVulnerablePlayerId:
      state.unoVulnerablePlayerId === targetPlayer.id &&
      updatedPlayers[targetIndex]!.hand.length >= 2
        ? null
        : state.unoVulnerablePlayerId,
  };

  nextState = checkMercyElimination(nextState, targetIndex, events);
  return { state: nextState, totalDrawn: drawnCards.length };
}

function drawFixedCount(
  state: GameState,
  targetIndex: number,
  count: number,
  reason: string,
  events: GameEvent[],
): { state: GameState; drawn: Card[] } {
  const res = drawCardsFromPile(
    state.drawPile,
    state.discardPile,
    state.setAside,
    count,
    state.rngState,
  );
  if (res.reshuffledCount > 0) {
    events.push({ type: 'reshuffled', count: res.reshuffledCount });
  }

  const targetPlayer = state.players[targetIndex]!;
  const updatedPlayers = state.players.map((p, i) =>
    i === targetIndex ? { ...p, hand: [...p.hand, ...res.drawn] } : p,
  );

  if (res.drawn.length > 0) {
    events.push({
      type: 'cardsDrawn',
      playerId: targetPlayer.id,
      count: res.drawn.length,
      reason,
    });
  }

  let nextState: GameState = {
    ...state,
    players: updatedPlayers,
    drawPile: res.drawPile,
    discardPile: res.discardPile,
    setAside: res.setAside,
    rngState: res.rngState,
    unoVulnerablePlayerId:
      state.unoVulnerablePlayerId === targetPlayer.id &&
      updatedPlayers[targetIndex]!.hand.length >= 2
        ? null
        : state.unoVulnerablePlayerId,
  };

  nextState = checkMercyElimination(nextState, targetIndex, events);
  return { state: nextState, drawn: res.drawn };
}

function resolveColorChoiceEffect(
  state: GameState,
  choice: PendingColorChoice,
  chosenColor: ActiveColor,
  events: GameEvent[],
): GameState {
  events.push({ type: 'colorChosen', playerId: choice.playerId, color: chosenColor });

  let nextState: GameState = {
    ...state,
    currentColor: chosenColor,
    pendingColorChoice: null,
    phase: 'play',
  };

  if (choice.reason === 'firstCard') {
    return nextState;
  }

  const actorIndex = nextState.players.findIndex((p) => p.id === choice.playedByPlayerId);

  if (choice.reason === 'wild') {
    return {
      ...nextState,
      currentPlayerIndex: getNextActivePlayerIndex(
        nextState.players,
        actorIndex,
        nextState.direction,
        1,
      ),
    };
  }

  if (choice.reason === 'colorRoulette') {
    const victimIndex = nextState.players.findIndex((p) => p.id === choice.playerId);
    const res = drawUntilColor(
      nextState,
      victimIndex,
      chosenColor,
      0,
      'colorRoulette',
      events,
    );
    nextState = res.state;
    events.push({
      type: 'colorRouletteResolved',
      playerId: choice.playerId,
      color: chosenColor,
      cardsDrawn: res.totalDrawn,
    });
    if (nextState.phase === 'roundOver' || nextState.phase === 'matchOver') {
      return nextState;
    }
    return {
      ...nextState,
      currentPlayerIndex: getNextActivePlayerIndex(
        nextState.players,
        victimIndex,
        nextState.direction,
        1,
      ),
    };
  }

  if (choice.reason === 'wildReverseDraw4') {
    const activeCount = getActivePlayerCount(nextState.players);
    if (activeCount === 2) {
      // In 2-player, Reverse acts as Skip; Wild Reverse Draw 4 sends +4 back to the actor?
      // Official 2-player Reverse acts as Skip, so target is the opponent (or next in reversed direction).
      // Keeping direction flip + next active player targets the opponent cleanly.
      const newDir: 1 | -1 = nextState.direction === 1 ? -1 : 1;
      events.push({ type: 'directionReversed', direction: newDir });
      nextState = { ...nextState, direction: newDir };
    } else {
      const newDir: 1 | -1 = nextState.direction === 1 ? -1 : 1;
      events.push({ type: 'directionReversed', direction: newDir });
      nextState = { ...nextState, direction: newDir };
    }

    const nextIdx = getNextActivePlayerIndex(nextState.players, actorIndex, nextState.direction, 1);
    const prevCount = nextState.pendingDraw?.count ?? 0;
    const totalCount = prevCount + choice.drawCount;

    if (nextState.settings.stacking !== 'off') {
      return {
        ...nextState,
        currentPlayerIndex: nextIdx,
        pendingDraw: {
          count: totalCount,
          minValue: choice.drawCount,
          sourceKind: 'wildReverseDraw4',
        },
      };
    }

    const drawn = drawFixedCount(nextState, nextIdx, totalCount, 'wildReverseDraw4', events);
    nextState = drawn.state;
    if (nextState.phase === 'roundOver' || nextState.phase === 'matchOver') {
      return nextState;
    }
    return {
      ...nextState,
      currentPlayerIndex: getNextActivePlayerIndex(nextState.players, nextIdx, nextState.direction, 1),
    };
  }

  if (choice.reason === 'wildDrawColor') {
    const nextIdx = getNextActivePlayerIndex(nextState.players, actorIndex, nextState.direction, 1);
    const challenger = nextState.players[nextIdx]!;
    if (nextState.settings.challengeEnabled) {
      const pendingChallenge: PendingChallenge = {
        offenderId: choice.playedByPlayerId,
        challengerId: challenger.id,
        cardKind: 'wildDrawColor',
        chosenColor,
        previousColor: choice.previousColor,
        offenderHadMatchingColor: choice.offenderHadMatchingColor,
        drawCount: 0,
      };
      return {
        ...nextState,
        currentPlayerIndex: nextIdx,
        phase: 'challengeWindow',
        pendingChallenge,
      };
    }

    const res = drawUntilColor(nextState, nextIdx, chosenColor, 0, 'wildDrawColor', events);
    nextState = res.state;
    if (nextState.phase === 'roundOver' || nextState.phase === 'matchOver') {
      return nextState;
    }
    return {
      ...nextState,
      currentPlayerIndex: getNextActivePlayerIndex(nextState.players, nextIdx, nextState.direction, 1),
    };
  }

  // wildDraw (+2 in Flip, +4 in Classic, +6/+10 in No Mercy)
  const nextIdx = getNextActivePlayerIndex(nextState.players, actorIndex, nextState.direction, 1);
  const prevCount = nextState.pendingDraw?.count ?? 0;
  const totalCount = prevCount + choice.drawCount;

  // Classic Wild Draw Four challenge window (when not already in a stacking chain)
  if (
    nextState.mode === 'classic' &&
    choice.drawCount === 4 &&
    nextState.settings.challengeEnabled &&
    prevCount === 0
  ) {
    const challenger = nextState.players[nextIdx]!;
    const pendingChallenge: PendingChallenge = {
      offenderId: choice.playedByPlayerId,
      challengerId: challenger.id,
      cardKind: 'wildDraw',
      chosenColor,
      previousColor: choice.previousColor,
      offenderHadMatchingColor: choice.offenderHadMatchingColor,
      drawCount: choice.drawCount,
    };
    return {
      ...nextState,
      currentPlayerIndex: nextIdx,
      phase: 'challengeWindow',
      pendingChallenge,
    };
  }

  if (nextState.settings.stacking !== 'off') {
    return {
      ...nextState,
      currentPlayerIndex: nextIdx,
      pendingDraw: {
        count: totalCount,
        minValue: choice.drawCount,
        sourceKind: 'wildDraw',
      },
    };
  }

  const drawn = drawFixedCount(nextState, nextIdx, totalCount, 'wildDraw', events);
  nextState = drawn.state;
  if (nextState.phase === 'roundOver' || nextState.phase === 'matchOver') {
    return nextState;
  }
  return {
    ...nextState,
    currentPlayerIndex: getNextActivePlayerIndex(nextState.players, nextIdx, nextState.direction, 1),
  };
}

function executePlayCard(
  state: GameState,
  playerIndex: number,
  cardId: number,
  chosenColor: ActiveColor | undefined,
  swapTargetId: string | undefined,
  isJumpIn: boolean,
  events: GameEvent[],
): ActionResult {
  const player = state.players[playerIndex]!;
  const cardIdx = player.hand.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) {
    return err('CARD_NOT_IN_HAND', `Card ${cardId} is not in player ${player.id}'s hand`);
  }

  const card = player.hand[cardIdx]!;
  const face = getActiveFace(card, state.currentSide);
  const previousColor = state.currentColor;

  if (isJumpIn) {
    if (!isJumpInMatch(state, card)) {
      return err('ILLEGAL_CARD', 'Card does not match top discard for jump-in');
    }
  } else if (state.phase === 'challengeWindow') {
    // Allow stacking a draw card during challenge window if stacking is enabled
    if (!state.pendingChallenge || state.settings.stacking === 'off') {
      return err('INVALID_PHASE', 'Cannot play a card during challenge window');
    }
    const syntheticState: GameState = {
      ...state,
      pendingDraw: {
        count: state.pendingChallenge.drawCount,
        minValue: state.pendingChallenge.drawCount,
        sourceKind: state.pendingChallenge.cardKind,
      },
    };
    if (!isCardStackable(syntheticState, card)) {
      return err('ILLEGAL_CARD', 'Card cannot be stacked on the pending draw');
    }
  } else {
    if (!isCardPlayable(state, card)) {
      return err('ILLEGAL_CARD', 'Card is not legal to play');
    }
  }

  if (chosenColor !== undefined && !isValidColorForState(state, chosenColor)) {
    return err('INVALID_COLOR', `Color ${chosenColor} is not valid for current side`);
  }

  // Check whether offender held a card matching previousColor (excluding the played card)
  const remainingHandBeforeDiscardAll = player.hand.filter((c) => c.id !== cardId);
  const offenderHadMatchingColor = remainingHandBeforeDiscardAll.some(
    (c) => getActiveFace(c, state.currentSide).color === previousColor,
  );

  // Handle Discard All (No Mercy): extra matching-color cards go under the played card
  let extraDiscards: Card[] = [];
  let newHand = remainingHandBeforeDiscardAll;
  if (face.kind === 'discardAll' && face.color !== 'wild') {
    extraDiscards = remainingHandBeforeDiscardAll.filter(
      (c) => getActiveFace(c, state.currentSide).color === face.color,
    );
    if (extraDiscards.length > 0) {
      const extraIds = new Set(extraDiscards.map((c) => c.id));
      newHand = remainingHandBeforeDiscardAll.filter((c) => !extraIds.has(c.id));
    }
  }

  const updatedPlayers = state.players.map((p, i) =>
    i === playerIndex ? { ...p, hand: newHand } : p,
  );

  // Extra discards go under the Discard All card so Discard All stays on top
  const newDiscardPile = [...state.discardPile, ...extraDiscards, card];

  events.push({
    type: 'cardPlayed',
    playerId: player.id,
    card,
    face,
    ...(isJumpIn ? { jumpIn: true } : {}),
  });

  if (extraDiscards.length > 0 && face.color !== 'wild') {
    events.push({
      type: 'discardAll',
      playerId: player.id,
      color: face.color,
      extraCount: extraDiscards.length,
    });
  }

  let nextState: GameState = {
    ...state,
    players: updatedPlayers,
    discardPile: newDiscardPile,
    currentPlayerIndex: playerIndex,
    drawnPlayableCardId: null,
    // Clear previous UNO vulnerability; set new one if this player now has 1 card
    unoVulnerablePlayerId: newHand.length === 1 ? player.id : null,
    // If played during challengeWindow (stacking), convert pendingChallenge into pendingDraw
    pendingDraw:
      state.phase === 'challengeWindow' && state.pendingChallenge
        ? {
            count: state.pendingChallenge.drawCount,
            minValue: state.pendingChallenge.drawCount,
            sourceKind: state.pendingChallenge.cardKind,
          }
        : state.pendingDraw,
    pendingChallenge: null,
    phase: 'play',
  };

  if (face.color !== 'wild') {
    nextState = { ...nextState, currentColor: face.color };
  }

  // Check if player emptied their hand -> round over immediately
  if (newHand.length === 0) {
    nextState = finalizeRound(nextState, player.id, events);
    return { ok: true, state: nextState, events };
  }

  // Handle wild cards
  if (face.color === 'wild') {
    if (face.kind === 'colorRoulette') {
      // Official Mattel No Mercy rule: the NEXT player chooses the color
      const nextIdx = getNextActivePlayerIndex(
        nextState.players,
        playerIndex,
        nextState.direction,
        1,
      );
      const nextPlayer = nextState.players[nextIdx]!;
      const pendingChoice: PendingColorChoice = {
        playerId: nextPlayer.id,
        reason: 'colorRoulette',
        playedByPlayerId: player.id,
        cardKind: 'colorRoulette',
        previousColor,
        offenderHadMatchingColor,
        drawCount: 0,
      };
      return {
        ok: true,
        state: {
          ...nextState,
          currentPlayerIndex: nextIdx,
          phase: 'chooseColor',
          pendingColorChoice: pendingChoice,
        },
        events,
      };
    }

    const reason: PendingColorChoice['reason'] =
      face.kind === 'wildReverseDraw4'
        ? 'wildReverseDraw4'
        : face.kind === 'wildDrawColor'
          ? 'wildDrawColor'
          : face.kind === 'wildDraw'
            ? 'wildDraw'
            : 'wild';

    const pendingChoice: PendingColorChoice = {
      playerId: player.id,
      reason,
      playedByPlayerId: player.id,
      cardKind: face.kind,
      previousColor,
      offenderHadMatchingColor,
      drawCount: getDrawValue(face),
    };

    if (chosenColor !== undefined) {
      nextState = resolveColorChoiceEffect(nextState, pendingChoice, chosenColor, events);
      return { ok: true, state: nextState, events };
    }

    return {
      ok: true,
      state: {
        ...nextState,
        phase: 'chooseColor',
        pendingColorChoice: pendingChoice,
      },
      events,
    };
  }

  // Handle colored cards
  if (face.kind === 'flip' && nextState.mode === 'flip') {
    const newSide: Side = nextState.currentSide === 'light' ? 'dark' : 'light';
    const flippedTopFace = getActiveFace(card, newSide);
    const validColors = getValidColors('flip', newSide);
    const newColor: ActiveColor =
      flippedTopFace.color !== 'wild' ? flippedTopFace.color : validColors[0]!;

    events.push({ type: 'sideFlipped', side: newSide, newColor });

    return {
      ok: true,
      state: {
        ...nextState,
        currentSide: newSide,
        currentColor: newColor,
        currentPlayerIndex: getNextActivePlayerIndex(
          nextState.players,
          playerIndex,
          nextState.direction,
          1,
        ),
      },
      events,
    };
  }

  if (face.kind === 'skip') {
    const skippedIdx = getNextActivePlayerIndex(
      nextState.players,
      playerIndex,
      nextState.direction,
      1,
    );
    events.push({ type: 'playerSkipped', playerId: nextState.players[skippedIdx]!.id });
    return {
      ok: true,
      state: {
        ...nextState,
        currentPlayerIndex: getNextActivePlayerIndex(
          nextState.players,
          skippedIdx,
          nextState.direction,
          1,
        ),
      },
      events,
    };
  }

  if (face.kind === 'skipEveryone') {
    for (const p of nextState.players) {
      if (!p.eliminated && p.id !== player.id) {
        events.push({ type: 'playerSkipped', playerId: p.id });
      }
    }
    // Same player plays again
    return {
      ok: true,
      state: {
        ...nextState,
        currentPlayerIndex: playerIndex,
      },
      events,
    };
  }

  if (face.kind === 'reverse') {
    const activeCount = getActivePlayerCount(nextState.players);
    if (activeCount === 2) {
      const skippedIdx = getNextActivePlayerIndex(
        nextState.players,
        playerIndex,
        nextState.direction,
        1,
      );
      events.push({ type: 'playerSkipped', playerId: nextState.players[skippedIdx]!.id });
      return {
        ok: true,
        state: {
          ...nextState,
          currentPlayerIndex: playerIndex,
        },
        events,
      };
    }

    const newDir: 1 | -1 = nextState.direction === 1 ? -1 : 1;
    events.push({ type: 'directionReversed', direction: newDir });
    return {
      ok: true,
      state: {
        ...nextState,
        direction: newDir,
        currentPlayerIndex: getNextActivePlayerIndex(nextState.players, playerIndex, newDir, 1),
      },
      events,
    };
  }

  if (face.kind === 'draw') {
    const val = face.value ?? 2;
    const nextIdx = getNextActivePlayerIndex(nextState.players, playerIndex, nextState.direction, 1);
    const prevCount = nextState.pendingDraw?.count ?? 0;
    const totalCount = prevCount + val;

    if (nextState.settings.stacking !== 'off') {
      return {
        ok: true,
        state: {
          ...nextState,
          currentPlayerIndex: nextIdx,
          pendingDraw: {
            count: totalCount,
            minValue: val,
            sourceKind: 'draw',
          },
        },
        events,
      };
    }

    const drawn = drawFixedCount(nextState, nextIdx, totalCount, 'drawCardPenalty', events);
    nextState = drawn.state;
    if (nextState.phase === 'roundOver' || nextState.phase === 'matchOver') {
      return { ok: true, state: nextState, events };
    }
    return {
      ok: true,
      state: {
        ...nextState,
        currentPlayerIndex: getNextActivePlayerIndex(
          nextState.players,
          nextIdx,
          nextState.direction,
          1,
        ),
      },
      events,
    };
  }

  // 7-0 rules
  if (nextState.settings.sevenZero && face.kind === 'number') {
    if (face.value === 0) {
      const activeIndices: number[] = [];
      for (let i = 0; i < nextState.players.length; i++) {
        if (!nextState.players[i]!.eliminated) activeIndices.push(i);
      }
      if (activeIndices.length > 1) {
        const handsCopy = nextState.players.map((p) => p.hand);
        const rotatedPlayers = nextState.players.map((p) => ({ ...p }));
        for (let k = 0; k < activeIndices.length; k++) {
          const fromIdx = activeIndices[k]!;
          const toPos =
            nextState.direction === 1
              ? (k + 1) % activeIndices.length
              : (k - 1 + activeIndices.length) % activeIndices.length;
          const toIdx = activeIndices[toPos]!;
          rotatedPlayers[toIdx]!.hand = handsCopy[fromIdx]!;
        }
        events.push({ type: 'handsPassed', direction: nextState.direction });
        nextState = {
          ...nextState,
          players: rotatedPlayers,
        };
      }
      return {
        ok: true,
        state: {
          ...nextState,
          currentPlayerIndex: getNextActivePlayerIndex(
            nextState.players,
            playerIndex,
            nextState.direction,
            1,
          ),
        },
        events,
      };
    }

    if (face.value === 7 && getActivePlayerCount(nextState.players) > 1) {
      if (swapTargetId !== undefined) {
        const targetIdx = nextState.players.findIndex(
          (p) => p.id === swapTargetId && !p.eliminated && p.id !== player.id,
        );
        if (targetIdx === -1) {
          return err('INVALID_TARGET', `Invalid swap target ${swapTargetId}`);
        }
        const handA = nextState.players[playerIndex]!.hand;
        const handB = nextState.players[targetIdx]!.hand;
        const swappedPlayers = nextState.players.map((p, i) => {
          if (i === playerIndex) return { ...p, hand: handB };
          if (i === targetIdx) return { ...p, hand: handA };
          return p;
        });
        events.push({
          type: 'handsSwapped',
          playerAId: player.id,
          playerBId: nextState.players[targetIdx]!.id,
        });
        return {
          ok: true,
          state: {
            ...nextState,
            players: swappedPlayers,
            currentPlayerIndex: getNextActivePlayerIndex(
              swappedPlayers,
              playerIndex,
              nextState.direction,
              1,
            ),
          },
          events,
        };
      }

      return {
        ok: true,
        state: {
          ...nextState,
          phase: 'chooseSwapTarget',
          pendingSwapPlayerId: player.id,
        },
        events,
      };
    }
  }

  // Normal number or Discard All turn advance
  return {
    ok: true,
    state: {
      ...nextState,
      currentPlayerIndex: getNextActivePlayerIndex(
        nextState.players,
        playerIndex,
        nextState.direction,
        1,
      ),
    },
    events,
  };
}

export function applyAction(state: GameState, action: Action): ActionResult {
  if (state.phase === 'roundOver' || state.phase === 'matchOver') {
    return err('INVALID_PHASE', `Game is already in phase ${state.phase}`);
  }

  const playerIndex = state.players.findIndex((p) => p.id === action.playerId);
  if (playerIndex === -1) {
    return err('PLAYER_NOT_FOUND', `Player ${action.playerId} not found`);
  }
  const player = state.players[playerIndex]!;
  if (player.eliminated) {
    return err('PLAYER_ELIMINATED', `Player ${action.playerId} is eliminated`);
  }

  const events: GameEvent[] = [];

  // Out-of-turn actions: callUno, catchUno, jumpIn
  if (action.type === 'callUno') {
    if (state.unoVulnerablePlayerId !== player.id) {
      return err('NO_UNO_VULNERABLE', 'Player is not currently vulnerable to UNO catch');
    }
    events.push({ type: 'unoCalled', playerId: player.id });
    return {
      ok: true,
      state: { ...state, unoVulnerablePlayerId: null },
      events,
    };
  }

  if (action.type === 'catchUno') {
    if (
      !state.unoVulnerablePlayerId ||
      state.unoVulnerablePlayerId !== action.targetPlayerId ||
      action.targetPlayerId === player.id
    ) {
      return err('NO_UNO_VULNERABLE', 'Target player cannot be caught for UNO right now');
    }
    const targetIdx = state.players.findIndex((p) => p.id === action.targetPlayerId);
    if (targetIdx === -1) {
      return err('INVALID_TARGET', 'Target player not found');
    }
    events.push({
      type: 'unoCaught',
      catcherId: player.id,
      targetId: action.targetPlayerId,
      penalty: state.settings.unoPenalty,
    });
    const drawn = drawFixedCount(
      { ...state, unoVulnerablePlayerId: null },
      targetIdx,
      state.settings.unoPenalty,
      'unoPenalty',
      events,
    );
    return { ok: true, state: drawn.state, events };
  }

  if (action.type === 'jumpIn') {
    if (!state.settings.jumpIn) {
      return err('JUMP_IN_DISABLED', 'Jump-in is disabled');
    }
    if (state.phase !== 'play' || state.pendingDraw !== null) {
      return err('INVALID_PHASE', 'Cannot jump in right now');
    }
    return executePlayCard(
      state,
      playerIndex,
      action.cardId,
      action.chosenColor,
      action.swapTargetId,
      true,
      events,
    );
  }

  // Phase-specific actions
  if (action.type === 'chooseColor') {
    if (state.phase !== 'chooseColor' || !state.pendingColorChoice) {
      return err('INVALID_PHASE', 'Not waiting for a color choice');
    }
    if (state.pendingColorChoice.playerId !== player.id) {
      return err('NOT_YOUR_TURN', 'Another player must choose the color');
    }
    if (!isValidColorForState(state, action.color)) {
      return err('INVALID_COLOR', `Color ${action.color} is not valid for current side`);
    }
    const nextState = resolveColorChoiceEffect(
      state,
      state.pendingColorChoice,
      action.color,
      events,
    );
    return { ok: true, state: nextState, events };
  }

  if (action.type === 'chooseSwapTarget') {
    if (state.phase !== 'chooseSwapTarget' || state.pendingSwapPlayerId !== player.id) {
      return err('INVALID_PHASE', 'Not waiting for a swap target');
    }
    const targetIdx = state.players.findIndex(
      (p) => p.id === action.targetPlayerId && !p.eliminated && p.id !== player.id,
    );
    if (targetIdx === -1) {
      return err('INVALID_TARGET', 'Invalid swap target');
    }
    const handA = state.players[playerIndex]!.hand;
    const handB = state.players[targetIdx]!.hand;
    const swappedPlayers = state.players.map((p, i) => {
      if (i === playerIndex) return { ...p, hand: handB };
      if (i === targetIdx) return { ...p, hand: handA };
      return p;
    });
    events.push({
      type: 'handsSwapped',
      playerAId: player.id,
      playerBId: state.players[targetIdx]!.id,
    });
    return {
      ok: true,
      state: {
        ...state,
        players: swappedPlayers,
        phase: 'play',
        pendingSwapPlayerId: null,
        currentPlayerIndex: getNextActivePlayerIndex(
          swappedPlayers,
          playerIndex,
          state.direction,
          1,
        ),
      },
      events,
    };
  }

  if (action.type === 'challenge' || action.type === 'declineChallenge') {
    if (state.phase !== 'challengeWindow' || !state.pendingChallenge) {
      return err('INVALID_PHASE', 'No active challenge window');
    }
    if (state.pendingChallenge.challengerId !== player.id) {
      return err('NOT_YOUR_TURN', 'Only the targeted player can respond to the challenge');
    }
    const ch = state.pendingChallenge;
    const offenderIdx = state.players.findIndex((p) => p.id === ch.offenderId);
    const challengerIdx = playerIndex;

    let nextState: GameState = {
      ...state,
      phase: 'play',
      pendingChallenge: null,
    };

    if (action.type === 'declineChallenge') {
      if (ch.cardKind === 'wildDrawColor') {
        const res = drawUntilColor(
          nextState,
          challengerIdx,
          ch.chosenColor,
          0,
          'wildDrawColor',
          events,
        );
        nextState = res.state;
      } else {
        const res = drawFixedCount(nextState, challengerIdx, ch.drawCount, 'wildDraw', events);
        nextState = res.state;
      }
      if (nextState.phase === 'roundOver' || nextState.phase === 'matchOver') {
        return { ok: true, state: nextState, events };
      }
      return {
        ok: true,
        state: {
          ...nextState,
          currentPlayerIndex: getNextActivePlayerIndex(
            nextState.players,
            challengerIdx,
            nextState.direction,
            1,
          ),
        },
        events,
      };
    }

    // Challenger chose to challenge
    if (ch.offenderHadMatchingColor) {
      // Offender is guilty -> offender takes the penalty, challenger gets their turn
      let cardsDrawn = 0;
      if (ch.cardKind === 'wildDrawColor') {
        const res = drawUntilColor(
          nextState,
          offenderIdx,
          ch.chosenColor,
          0,
          'challengeLost',
          events,
        );
        nextState = res.state;
        cardsDrawn = res.totalDrawn;
      } else {
        const res = drawFixedCount(nextState, offenderIdx, ch.drawCount, 'challengeLost', events);
        nextState = res.state;
        cardsDrawn = res.drawn.length;
      }
      events.push({
        type: 'challengeResolved',
        challengerId: ch.challengerId,
        offenderId: ch.offenderId,
        guilty: true,
        drawnById: ch.offenderId,
        cardsDrawn,
      });
      if (nextState.phase === 'roundOver' || nextState.phase === 'matchOver') {
        return { ok: true, state: nextState, events };
      }
      return {
        ok: true,
        state: {
          ...nextState,
          currentPlayerIndex: challengerIdx,
        },
        events,
      };
    }

    // Offender is innocent -> challenger draws penalty + 2 extra and loses turn
    let cardsDrawn = 0;
    if (ch.cardKind === 'wildDrawColor') {
      const res = drawUntilColor(
        nextState,
        challengerIdx,
        ch.chosenColor,
        2,
        'challengeFailed',
        events,
      );
      nextState = res.state;
      cardsDrawn = res.totalDrawn;
    } else {
      const res = drawFixedCount(
        nextState,
        challengerIdx,
        ch.drawCount + 2,
        'challengeFailed',
        events,
      );
      nextState = res.state;
      cardsDrawn = res.drawn.length;
    }
    events.push({
      type: 'challengeResolved',
      challengerId: ch.challengerId,
      offenderId: ch.offenderId,
      guilty: false,
      drawnById: ch.challengerId,
      cardsDrawn,
    });
    if (nextState.phase === 'roundOver' || nextState.phase === 'matchOver') {
      return { ok: true, state: nextState, events };
    }
    return {
      ok: true,
      state: {
        ...nextState,
        currentPlayerIndex: getNextActivePlayerIndex(
          nextState.players,
          challengerIdx,
          nextState.direction,
          1,
        ),
      },
      events,
    };
  }

  // Turn-based actions: playCard, drawCard, passAfterDraw
  const currentPlayer = state.players[state.currentPlayerIndex]!;
  if (currentPlayer.id !== player.id) {
    return err('NOT_YOUR_TURN', `It is ${currentPlayer.id}'s turn, not ${player.id}'s`);
  }

  if (action.type === 'playCard') {
    if (state.phase !== 'play' && state.phase !== 'challengeWindow') {
      return err('INVALID_PHASE', `Cannot play a card during phase ${state.phase}`);
    }
    if (state.drawnPlayableCardId !== null && action.cardId !== state.drawnPlayableCardId) {
      return err('ILLEGAL_CARD', 'After drawing, you may only play the card you just drew');
    }
    return executePlayCard(
      state,
      playerIndex,
      action.cardId,
      action.chosenColor,
      action.swapTargetId,
      false,
      events,
    );
  }

  if (action.type === 'passAfterDraw') {
    if (state.phase !== 'play' || state.drawnPlayableCardId === null) {
      return err('CANNOT_PASS', 'You can only pass after drawing a playable card');
    }
    if (state.settings.forcePlayDrawn) {
      return err('CANNOT_PASS', 'Passing after drawing a playable card is disabled');
    }
    return {
      ok: true,
      state: {
        ...state,
        drawnPlayableCardId: null,
        currentPlayerIndex: getNextActivePlayerIndex(
          state.players,
          playerIndex,
          state.direction,
          1,
        ),
      },
      events,
    };
  }

  if (action.type === 'drawCard') {
    if (state.phase !== 'play') {
      return err('INVALID_PHASE', `Cannot draw during phase ${state.phase}`);
    }
    if (state.drawnPlayableCardId !== null) {
      return err('CANNOT_DRAW', 'You already drew a playable card this turn');
    }

    // Clear previous player's UNO vulnerability once next player takes a turn action
    let nextState: GameState = {
      ...state,
      unoVulnerablePlayerId: null,
    };

    // Facing a stacked draw penalty -> take the whole stack and lose turn
    if (nextState.pendingDraw !== null) {
      const count = nextState.pendingDraw.count;
      const drawn = drawFixedCount(
        { ...nextState, pendingDraw: null },
        playerIndex,
        count,
        'stackedPenalty',
        events,
      );
      nextState = drawn.state;
      if (nextState.phase === 'roundOver' || nextState.phase === 'matchOver') {
        return { ok: true, state: nextState, events };
      }
      return {
        ok: true,
        state: {
          ...nextState,
          currentPlayerIndex: getNextActivePlayerIndex(
            nextState.players,
            playerIndex,
            nextState.direction,
            1,
          ),
        },
        events,
      };
    }

    // Draw until playable
    if (nextState.settings.drawUntilPlayable) {
      let guard = 0;
      let playableCard: Card | null = null;
      while (guard < 300) {
        guard++;
        const step = drawFixedCount(nextState, playerIndex, 1, 'drawUntilPlayable', events);
        nextState = step.state;
        if (nextState.phase === 'roundOver' || nextState.phase === 'matchOver') {
          return { ok: true, state: nextState, events };
        }
        if (nextState.players[playerIndex]!.eliminated) {
          return {
            ok: true,
            state: {
              ...nextState,
              currentPlayerIndex: getNextActivePlayerIndex(
                nextState.players,
                playerIndex,
                nextState.direction,
                1,
              ),
            },
            events,
          };
        }
        if (step.drawn.length === 0) {
          break;
        }
        const card = step.drawn[0]!;
        if (isCardPlayable(nextState, card)) {
          playableCard = card;
          break;
        }
      }

      if (playableCard) {
        return {
          ok: true,
          state: {
            ...nextState,
            drawnPlayableCardId: playableCard.id,
          },
          events,
        };
      }

      // Deck exhausted without finding a playable card -> pass turn safely
      return {
        ok: true,
        state: {
          ...nextState,
          currentPlayerIndex: getNextActivePlayerIndex(
            nextState.players,
            playerIndex,
            nextState.direction,
            1,
          ),
        },
        events,
      };
    }

    // Standard single draw
    const step = drawFixedCount(nextState, playerIndex, 1, 'draw', events);
    nextState = step.state;
    if (nextState.phase === 'roundOver' || nextState.phase === 'matchOver') {
      return { ok: true, state: nextState, events };
    }
    if (nextState.players[playerIndex]!.eliminated) {
      return {
        ok: true,
        state: {
          ...nextState,
          currentPlayerIndex: getNextActivePlayerIndex(
            nextState.players,
            playerIndex,
            nextState.direction,
            1,
          ),
        },
        events,
      };
    }

    const drawnCard = step.drawn[0];
    if (drawnCard && isCardPlayable(nextState, drawnCard)) {
      return {
        ok: true,
        state: {
          ...nextState,
          drawnPlayableCardId: drawnCard.id,
        },
        events,
      };
    }

    return {
      ok: true,
      state: {
        ...nextState,
        currentPlayerIndex: getNextActivePlayerIndex(
          nextState.players,
          playerIndex,
          nextState.direction,
          1,
        ),
      },
      events,
    };
  }

  return err('INVALID_PHASE', 'Unhandled action');
}

export function getLegalActions(state: GameState, playerId: string): Action[] {
  if (state.phase === 'roundOver' || state.phase === 'matchOver') {
    return [];
  }

  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.eliminated) {
    return [];
  }

  const actions: Action[] = [];

  // UNO call / catch
  if (state.unoVulnerablePlayerId === playerId) {
    actions.push({ type: 'callUno', playerId });
  } else if (state.unoVulnerablePlayerId && state.unoVulnerablePlayerId !== playerId) {
    actions.push({
      type: 'catchUno',
      playerId,
      targetPlayerId: state.unoVulnerablePlayerId,
    });
  }

  if (state.phase === 'chooseColor') {
    if (state.pendingColorChoice?.playerId === playerId) {
      for (const color of getValidColors(state.mode, state.currentSide)) {
        actions.push({ type: 'chooseColor', playerId, color });
      }
    }
    return actions;
  }

  if (state.phase === 'chooseSwapTarget') {
    if (state.pendingSwapPlayerId === playerId) {
      for (const other of state.players) {
        if (!other.eliminated && other.id !== playerId) {
          actions.push({ type: 'chooseSwapTarget', playerId, targetPlayerId: other.id });
        }
      }
    }
    return actions;
  }

  if (state.phase === 'challengeWindow') {
    if (state.pendingChallenge?.challengerId === playerId) {
      actions.push({ type: 'challenge', playerId });
      actions.push({ type: 'declineChallenge', playerId });
      if (state.settings.stacking !== 'off') {
        const syntheticState: GameState = {
          ...state,
          pendingDraw: {
            count: state.pendingChallenge.drawCount,
            minValue: state.pendingChallenge.drawCount,
            sourceKind: state.pendingChallenge.cardKind,
          },
        };
        for (const card of player.hand) {
          if (isCardStackable(syntheticState, card)) {
            actions.push({ type: 'playCard', playerId, cardId: card.id });
          }
        }
      }
    }
    return actions;
  }

  // phase === 'play'
  const currentPlayer = state.players[state.currentPlayerIndex]!;
  if (currentPlayer.id === playerId) {
    if (state.drawnPlayableCardId !== null) {
      actions.push({ type: 'playCard', playerId, cardId: state.drawnPlayableCardId });
      if (!state.settings.forcePlayDrawn) {
        actions.push({ type: 'passAfterDraw', playerId });
      }
      return actions;
    }

    for (const card of player.hand) {
      if (isCardPlayable(state, card)) {
        actions.push({ type: 'playCard', playerId, cardId: card.id });
      }
    }
    actions.push({ type: 'drawCard', playerId });
  } else if (state.settings.jumpIn && state.pendingDraw === null) {
    for (const card of player.hand) {
      if (isJumpInMatch(state, card)) {
        actions.push({ type: 'jumpIn', playerId, cardId: card.id });
      }
    }
  }

  return actions;
}

export function viewFor(state: GameState, playerId: string): GameView {
  const viewer = state.players.find((p) => p.id === playerId);
  return {
    mode: state.mode,
    settings: { ...state.settings },
    viewerId: playerId,
    hand: viewer ? viewer.hand.map((c) => ({ ...c, light: { ...c.light }, ...(c.dark ? { dark: { ...c.dark } } : {}) })) : [],
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      cardCount: p.hand.length,
      isBot: p.isBot,
      afk: p.afk,
      eliminated: p.eliminated,
      connected: p.connected,
    })),
    drawPileCount: state.drawPile.length,
    topDiscard: getTopDiscard(state),
    recentDiscards: state.discardPile.slice(-5),
    discardPileCount: state.discardPile.length,
    setAsideCount: state.setAside.length,
    direction: state.direction,
    currentPlayerId: state.players[state.currentPlayerIndex]!.id,
    currentColor: state.currentColor,
    currentSide: state.currentSide,
    pendingDraw: state.pendingDraw ? { ...state.pendingDraw } : null,
    pendingChallenge: state.pendingChallenge
      ? {
          offenderId: state.pendingChallenge.offenderId,
          challengerId: state.pendingChallenge.challengerId,
          cardKind: state.pendingChallenge.cardKind,
          chosenColor: state.pendingChallenge.chosenColor,
          drawCount: state.pendingChallenge.drawCount,
        }
      : null,
    pendingColorChoicePlayerId: state.pendingColorChoice?.playerId ?? null,
    pendingSwapPlayerId: state.pendingSwapPlayerId,
    phase: state.phase,
    drawnPlayableCardId:
      state.players[state.currentPlayerIndex]!.id === playerId ? state.drawnPlayableCardId : null,
    unoVulnerablePlayerId: state.unoVulnerablePlayerId,
    scores: { ...state.scores },
    roundHistory: state.roundHistory.slice(),
    roundNumber: state.roundNumber,
    roundWinnerId: state.roundWinnerId,
    matchWinnerId: state.matchWinnerId,
  };
}

function pickBestColor(state: GameState, playerId: string): ActiveColor {
  const valid = getValidColors(state.mode, state.currentSide);
  const player = state.players.find((p) => p.id === playerId);
  if (!player) return valid[0]!;

  const counts = new Map<ActiveColor, number>();
  for (const c of valid) counts.set(c, 0);
  for (const card of player.hand) {
    const face = getActiveFace(card, state.currentSide);
    if (face.color !== 'wild' && counts.has(face.color)) {
      counts.set(face.color, (counts.get(face.color) ?? 0) + 1);
    }
  }

  let best = valid[0]!;
  let bestCount = -1;
  for (const c of valid) {
    const cnt = counts.get(c) ?? 0;
    if (cnt > bestCount) {
      bestCount = cnt;
      best = c;
    }
  }
  return best;
}

export function autoPlayChoice(state: GameState, playerId: string): Action | null {
  const legal = getLegalActions(state, playerId);
  if (legal.length === 0) return null;

  const callUno = legal.find((a) => a.type === 'callUno');
  if (callUno) return callUno;

  if (state.phase === 'chooseColor') {
    const best = pickBestColor(state, playerId);
    return legal.find((a) => a.type === 'chooseColor' && a.color === best) ?? legal[0]!;
  }

  if (state.phase === 'chooseSwapTarget') {
    const targets = legal.filter(
      (a): a is Extract<Action, { type: 'chooseSwapTarget' }> => a.type === 'chooseSwapTarget',
    );
    if (targets.length > 0) {
      targets.sort((a, b) => {
        const pa = state.players.find((p) => p.id === a.targetPlayerId);
        const pb = state.players.find((p) => p.id === b.targetPlayerId);
        return (pa?.hand.length ?? 999) - (pb?.hand.length ?? 999);
      });
      return targets[0]!;
    }
  }

  if (state.phase === 'challengeWindow') {
    const stackPlay = legal.find((a) => a.type === 'playCard');
    if (stackPlay) return stackPlay;
    return legal.find((a) => a.type === 'declineChallenge') ?? legal[0]!;
  }

  const player = state.players.find((p) => p.id === playerId);
  const playActions = legal.filter(
    (a): a is Extract<Action, { type: 'playCard' }> => a.type === 'playCard',
  );

  if (playActions.length > 0 && player) {
    // Prefer non-wild legal cards first
    const nonWild = playActions.find((a) => {
      const card = player.hand.find((c) => c.id === a.cardId);
      return card && getActiveFace(card, state.currentSide).color !== 'wild';
    });
    return nonWild ?? playActions[0]!;
  }

  const drawAction = legal.find((a) => a.type === 'drawCard');
  if (drawAction) return drawAction;

  const passAction = legal.find((a) => a.type === 'passAfterDraw');
  if (passAction) return passAction;

  return legal[0]!;
}
