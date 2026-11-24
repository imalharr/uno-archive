import { nextFloat, nextInt } from '../rng.js';
import { getActiveFace, getDrawValue, getLegalCardIdsFromView, getValidColors } from '../rules.js';
import { getFacePoints } from '../scoring.js';
import { Action, ActiveColor, GameView, PlayerPublicView } from '../types.js';
import {
  BotDecisionResult,
  BotDifficulty,
  BotMemory,
  BotObservation,
  ObservedCard,
} from './types.js';

/**
 * Builds a strict, no-peek `BotObservation` from `viewFor(state, botId)`.
 */
export function buildBotObservation(view: GameView): BotObservation {
  const hand: ObservedCard[] = view.hand.map((c) => ({
    id: c.id,
    face: { ...getActiveFace(c, view.currentSide) },
  }));
  const topDiscardFace = view.topDiscard
    ? { ...getActiveFace(view.topDiscard, view.currentSide) }
    : null;

  return {
    botId: view.viewerId,
    mode: view.mode,
    settings: { ...view.settings },
    hand,
    players: view.players.map((p) => ({ ...p })),
    drawPileCount: view.drawPileCount,
    topDiscardFace,
    discardPileCount: view.discardPileCount,
    direction: view.direction,
    currentPlayerId: view.currentPlayerId,
    currentColor: view.currentColor,
    currentSide: view.currentSide,
    pendingDraw: view.pendingDraw ? { ...view.pendingDraw } : null,
    pendingChallenge: view.pendingChallenge ? { ...view.pendingChallenge } : null,
    pendingColorChoicePlayerId: view.pendingColorChoicePlayerId,
    pendingSwapPlayerId: view.pendingSwapPlayerId,
    phase: view.phase,
    drawnPlayableCardId: view.drawnPlayableCardId,
    unoVulnerablePlayerId: view.unoVulnerablePlayerId,
    scores: { ...view.scores },
    roundNumber: view.roundNumber,
  };
}

function getLegalActionsFromObservation(obs: BotObservation): Action[] {
  if (obs.phase === 'roundOver' || obs.phase === 'matchOver') return [];
  const me = obs.players.find((p) => p.id === obs.botId);
  if (!me || me.eliminated) return [];

  const actions: Action[] = [];

  if (obs.unoVulnerablePlayerId === obs.botId) {
    actions.push({ type: 'callUno', playerId: obs.botId });
  } else if (obs.unoVulnerablePlayerId && obs.unoVulnerablePlayerId !== obs.botId) {
    actions.push({
      type: 'catchUno',
      playerId: obs.botId,
      targetPlayerId: obs.unoVulnerablePlayerId,
    });
  }

  if (obs.phase === 'chooseColor') {
    if (obs.pendingColorChoicePlayerId === obs.botId) {
      for (const color of getValidColors(obs.mode, obs.currentSide)) {
        actions.push({ type: 'chooseColor', playerId: obs.botId, color });
      }
    }
    return actions;
  }

  if (obs.phase === 'chooseSwapTarget') {
    if (obs.pendingSwapPlayerId === obs.botId) {
      for (const other of obs.players) {
        if (!other.eliminated && other.id !== obs.botId) {
          actions.push({ type: 'chooseSwapTarget', playerId: obs.botId, targetPlayerId: other.id });
        }
      }
    }
    return actions;
  }

  if (obs.phase === 'challengeWindow') {
    if (obs.pendingChallenge?.challengerId === obs.botId) {
      actions.push({ type: 'challenge', playerId: obs.botId });
      actions.push({ type: 'declineChallenge', playerId: obs.botId });
      // Also check stackable cards during challengeWindow
      const legalIds = getLegalIdsForObs(obs);
      for (const cardId of legalIds) {
        actions.push({ type: 'playCard', playerId: obs.botId, cardId });
      }
    }
    return actions;
  }

  // phase === 'play'
  const legalIds = getLegalIdsForObs(obs);
  if (obs.currentPlayerId === obs.botId) {
    if (obs.drawnPlayableCardId !== null) {
      actions.push({ type: 'playCard', playerId: obs.botId, cardId: obs.drawnPlayableCardId });
      if (!obs.settings.forcePlayDrawn) {
        actions.push({ type: 'passAfterDraw', playerId: obs.botId });
      }
      return actions;
    }
    for (const cardId of legalIds) {
      actions.push({ type: 'playCard', playerId: obs.botId, cardId });
    }
    actions.push({ type: 'drawCard', playerId: obs.botId });
  } else if (obs.settings.jumpIn && obs.pendingDraw === null) {
    for (const cardId of legalIds) {
      actions.push({ type: 'jumpIn', playerId: obs.botId, cardId });
    }
  }

  return actions;
}

function getLegalIdsForObs(obs: BotObservation): number[] {
  // Construct a minimal GameView shell (with only active face) to reuse shared rule logic
  const syntheticView: GameView = {
    mode: obs.mode,
    settings: obs.settings,
    viewerId: obs.botId,
    hand: obs.hand.map((c) =>
      obs.currentSide === 'dark'
        ? { id: c.id, light: c.face, dark: c.face }
        : { id: c.id, light: c.face },
    ),
    players: obs.players,
    drawPileCount: obs.drawPileCount,
    topDiscard: obs.topDiscardFace
      ? obs.currentSide === 'dark'
        ? { id: -1, light: obs.topDiscardFace, dark: obs.topDiscardFace }
        : { id: -1, light: obs.topDiscardFace }
      : null,
    recentDiscards: [],
    discardPileCount: obs.discardPileCount,
    setAsideCount: 0,
    direction: obs.direction,
    currentPlayerId: obs.currentPlayerId,
    currentColor: obs.currentColor,
    currentSide: obs.currentSide,
    pendingDraw: obs.pendingDraw,
    pendingChallenge: obs.pendingChallenge,
    pendingColorChoicePlayerId: obs.pendingColorChoicePlayerId,
    pendingSwapPlayerId: obs.pendingSwapPlayerId,
    phase: obs.phase,
    drawnPlayableCardId: obs.drawnPlayableCardId,
    unoVulnerablePlayerId: obs.unoVulnerablePlayerId,
    scores: obs.scores,
    roundHistory: [],
    roundNumber: obs.roundNumber,
    roundWinnerId: null,
    matchWinnerId: null,
  };
  return getLegalCardIdsFromView(syntheticView);
}

function getNextOpponent(obs: BotObservation): PlayerPublicView | null {
  const n = obs.players.length;
  const myIdx = obs.players.findIndex((p) => p.id === obs.botId);
  if (myIdx === -1) return null;
  for (let step = 1; step < n; step++) {
    const idx = (myIdx + obs.direction * step + n * 2) % n;
    const p = obs.players[idx]!;
    if (!p.eliminated && p.id !== obs.botId) return p;
  }
  return null;
}

function getPrevOpponent(obs: BotObservation): PlayerPublicView | null {
  const n = obs.players.length;
  const myIdx = obs.players.findIndex((p) => p.id === obs.botId);
  if (myIdx === -1) return null;
  for (let step = 1; step < n; step++) {
    const idx = (myIdx - obs.direction * step + n * 2) % n;
    const p = obs.players[idx]!;
    if (!p.eliminated && p.id !== obs.botId) return p;
  }
  return null;
}

function countHandColors(obs: BotObservation): Map<ActiveColor, number> {
  const counts = new Map<ActiveColor, number>();
  for (const c of getValidColors(obs.mode, obs.currentSide)) {
    counts.set(c, 0);
  }
  for (const card of obs.hand) {
    if (card.face.color !== 'wild') {
      counts.set(card.face.color, (counts.get(card.face.color) ?? 0) + 1);
    }
  }
  return counts;
}

function estimateGuiltyProbability(obs: BotObservation, memory: BotMemory): number {
  const ch = obs.pendingChallenge;
  if (!ch) return 0;
  const offender = obs.players.find((p) => p.id === ch.offenderId);
  const handSize = offender?.cardCount ?? 4;
  // If memory says offender recently drew on currentColor, less likely they had it
  const prevColor = obs.currentColor;
  const lacked = memory.lackedColors[ch.offenderId]?.includes(prevColor) ?? false;
  if (lacked && handSize <= 3) return 0.12;

  // Approximate probability of holding at least 1 card of a color out of 4 colors: 1 - (0.75)^n
  const baseProb = 1 - Math.pow(0.75, Math.max(0, handSize));
  return lacked ? baseProb * 0.55 : baseProb;
}

function pickBestColor(
  obs: BotObservation,
  memory: BotMemory,
  difficulty: BotDifficulty,
  rngState: number,
): { color: ActiveColor; rngState: number } {
  const valid = getValidColors(obs.mode, obs.currentSide);
  if (difficulty === 'easy') {
    const step = nextInt(rngState, valid.length);
    return { color: valid[step.value]!, rngState: step.rngState };
  }

  // In No Mercy Color Roulette, the next player is choosing the color they will draw until!
  // Choosing a color with FEWER already-played cards means more copies remain in the deck -> fewer draws!
  if (obs.mode === 'nomercy' && obs.topDiscardFace?.kind === 'colorRoulette') {
    let best = valid[0]!;
    let lowestPlayed = Infinity;
    for (const c of valid) {
      const played = memory.playedByColor[c] ?? 0;
      if (played < lowestPlayed) {
        lowestPlayed = played;
        best = c;
      }
    }
    return { color: best, rngState };
  }

  const counts = countHandColors(obs);
  const nextOpp = getNextOpponent(obs);
  const nextLacks = nextOpp ? (memory.lackedColors[nextOpp.id] ?? []) : [];

  let best = valid[0]!;
  let bestScore = -Infinity;
  for (const c of valid) {
    let score = (counts.get(c) ?? 0) * 10;
    if (difficulty === 'hard' && nextLacks.includes(c)) {
      score += 8; // Lead next opponent into a color they lack
    }
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return { color: best, rngState };
}

function scoreCardPlay(
  obs: BotObservation,
  memory: BotMemory,
  card: ObservedCard,
  difficulty: BotDifficulty,
  conservative: boolean,
): number {
  const face = card.face;
  const counts = countHandColors(obs);
  const nextOpp = getNextOpponent(obs);
  const prevOpp = getPrevOpponent(obs);
  const nextLow = (nextOpp?.cardCount ?? 99) <= 2;
  const nextVeryLow = (nextOpp?.cardCount ?? 99) === 1;
  const handLen = obs.hand.length;
  const isMercyDanger = obs.mode === 'nomercy' && handLen >= obs.settings.mercyLimit - 7;

  // Base: shed higher-point cards earlier
  let score = getFacePoints(obs.mode, face) * 0.45;

  // Wild conservation: hold wilds unless needed or opponent is about to win
  if (face.color === 'wild') {
    score -= nextVeryLow ? 2 : 24;
  } else {
    // Prefer colors we hold more of (keeps options open)
    score += (counts.get(face.color) ?? 0) * 3.5;
    // Hard: bonus for switching to a color next opponent lacks
    if (difficulty === 'hard' && nextOpp && memory.lackedColors[nextOpp.id]?.includes(face.color)) {
      score += 14;
    }
  }

  // Offensive action cards when next player is low
  const drawVal = getDrawValue(face);
  if (drawVal > 0) {
    if (nextLow) score += 22 + drawVal * 2;
    else if (conservative) score -= 4;
    if (obs.pendingDraw) {
      // Stacking: strongly prefer stacking to avoid taking a big penalty!
      score += 35 + obs.pendingDraw.count * 3;
      if (isMercyDanger) score += 40;
    }
  }

  if (face.kind === 'skip' || face.kind === 'skipEveryone') {
    score += nextLow ? 20 : 6;
    if (face.kind === 'skipEveryone') score += 10;
  }

  if (face.kind === 'reverse') {
    if (obs.players.filter((p) => !p.eliminated).length === 2) {
      score += nextLow ? 20 : 8;
    } else if (nextLow && prevOpp && prevOpp.cardCount > (nextOpp?.cardCount ?? 0)) {
      score += 16;
    }
  }

  // No Mercy Discard All: huge value when it clears multiple matching cards
  if (face.kind === 'discardAll' && face.color !== 'wild') {
    const extraMatches = (counts.get(face.color) ?? 1) - 1;
    score += extraMatches * 22 + (isMercyDanger ? 18 : 0);
  }

  // 7-0 rules
  if (obs.settings.sevenZero && face.kind === 'number') {
    if (face.value === 7) {
      const smallestOpp = obs.players
        .filter((p) => !p.eliminated && p.id !== obs.botId)
        .reduce((min, p) => Math.min(min, p.cardCount), 99);
      if (smallestOpp < handLen - 1) {
        score += (handLen - smallestOpp) * 7;
      } else if (conservative || difficulty === 'hard') {
        score -= 18; // Don't swap away a smaller hand!
      }
    }
    if (face.value === 0 && prevOpp) {
      // In direction 1, prevOpp passes their hand to us
      if (prevOpp.cardCount < handLen - 1) {
        score += (handLen - prevOpp.cardCount) * 6;
      } else if (prevOpp.cardCount > handLen + 2) {
        score -= 16;
      }
    }
  }

  // UNO Flip: Flip card valuation
  if (face.kind === 'flip') {
    const minOpp = obs.players
      .filter((p) => !p.eliminated && p.id !== obs.botId)
      .reduce((min, p) => Math.min(min, p.cardCount), 99);
    if (minOpp <= 2) {
      score += 18; // Disrupt opponent who is close to winning on current side
    } else if (difficulty === 'hard' && obs.currentSide === 'dark' && handLen >= 6) {
      score += 8; // Escape high-scoring dark side when holding many cards
    }
  }

  // Classic Wild Draw Four legality: never play illegally by mistake on Normal/Hard
  if (obs.mode === 'classic' && face.kind === 'wildDraw') {
    const hasCurrentColor = obs.hand.some(
      (c) => c.id !== card.id && c.face.color === obs.currentColor,
    );
    if (hasCurrentColor) {
      score -= 45;
    }
  }

  return score;
}

function chooseInternal(
  obs: BotObservation,
  memory: BotMemory,
  difficulty: BotDifficulty,
  rngStateInput: number,
  conservative: boolean,
): { action: Action | null; rngState: number } {
  let rngState = rngStateInput;
  const legal = getLegalActionsFromObservation(obs);
  if (legal.length === 0) return { action: null, rngState };

  // 1. UNO Call
  const callUno = legal.find((a) => a.type === 'callUno');
  if (callUno) {
    if (difficulty === 'easy' && !conservative) {
      const f = nextFloat(rngState);
      rngState = f.rngState;
      // Easy forgets ~30% of the time
      if (f.value >= 0.3) return { action: callUno, rngState };
    } else {
      return { action: callUno, rngState };
    }
  }

  // 2. Catch UNO
  const catchUno = legal.find((a) => a.type === 'catchUno');
  if (catchUno && !conservative) {
    const f = nextFloat(rngState);
    rngState = f.rngState;
    const catchChance = difficulty === 'hard' ? 1.0 : difficulty === 'normal' ? 0.8 : 0.15;
    if (f.value < catchChance) return { action: catchUno, rngState };
  }

  // 3. Choose Color
  if (obs.phase === 'chooseColor') {
    const picked = pickBestColor(obs, memory, difficulty, rngState);
    rngState = picked.rngState;
    const act = legal.find((a) => a.type === 'chooseColor' && a.color === picked.color);
    return { action: act ?? legal[0]!, rngState };
  }

  // 4. Choose Swap Target (7)
  if (obs.phase === 'chooseSwapTarget') {
    const targets = legal.filter(
      (a): a is Extract<Action, { type: 'chooseSwapTarget' }> => a.type === 'chooseSwapTarget',
    );
    if (targets.length === 0) return { action: legal[0]!, rngState };
    if (difficulty === 'easy' && !conservative) {
      const step = nextInt(rngState, targets.length);
      return { action: targets[step.value]!, rngState: step.rngState };
    }
    targets.sort((a, b) => {
      const pa = obs.players.find((p) => p.id === a.targetPlayerId);
      const pb = obs.players.find((p) => p.id === b.targetPlayerId);
      const diff = (pa?.cardCount ?? 99) - (pb?.cardCount ?? 99);
      if (diff !== 0) return diff;
      // Hard tie-breaker: target score leader
      if (difficulty === 'hard') {
        return (obs.scores[b.targetPlayerId] ?? 0) - (obs.scores[a.targetPlayerId] ?? 0);
      }
      return 0;
    });
    return { action: targets[0]!, rngState };
  }

  // 5. Challenge Window
  if (obs.phase === 'challengeWindow') {
    // If stacking is legal during challenge window, prefer stacking on Normal/Hard
    const stackPlay = legal.find((a) => a.type === 'playCard');
    if (stackPlay && difficulty !== 'easy') {
      return { action: stackPlay, rngState };
    }

    const challengeAct = legal.find((a) => a.type === 'challenge');
    const declineAct = legal.find((a) => a.type === 'declineChallenge');
    if (!challengeAct || !declineAct) return { action: legal[0]!, rngState };

    if (difficulty === 'easy') {
      const f = nextFloat(rngState);
      return { action: f.value < 0.35 ? challengeAct : declineAct, rngState: f.rngState };
    }

    const pGuilty = estimateGuiltyProbability(obs, memory);
    const threshold = conservative ? 0.75 : difficulty === 'hard' ? 0.52 : 0.72;
    return { action: pGuilty >= threshold ? challengeAct : declineAct, rngState };
  }

  // 6. Jump-In (out of turn)
  const jumpIns = legal.filter(
    (a): a is Extract<Action, { type: 'jumpIn' }> => a.type === 'jumpIn',
  );
  if (jumpIns.length > 0 && obs.currentPlayerId !== obs.botId) {
    if (conservative || difficulty === 'easy') return { action: null, rngState };
    const f = nextFloat(rngState);
    rngState = f.rngState;
    if (difficulty === 'normal' && f.value > 0.25) return { action: null, rngState };
    return { action: jumpIns[0]!, rngState };
  }

  // 7. Play a card vs Draw / Pass
  const playActions = legal.filter(
    (a): a is Extract<Action, { type: 'playCard' }> => a.type === 'playCard',
  );

  if (playActions.length > 0) {
    if (difficulty === 'easy' && !conservative) {
      const step = nextInt(rngState, playActions.length);
      return { action: playActions[step.value]!, rngState: step.rngState };
    }

    const scored = playActions
      .map((act) => {
        const card = obs.hand.find((c) => c.id === act.cardId);
        return {
          act,
          score: card ? scoreCardPlay(obs, memory, card, difficulty, conservative) : -Infinity,
        };
      })
      .sort((a, b) => b.score - a.score);

    // Normal occasionally makes a human-like suboptimal play when multiple legal cards exist
    if (difficulty === 'normal' && !conservative && scored.length >= 2) {
      const f = nextFloat(rngState);
      rngState = f.rngState;
      if (f.value < 0.2) {
        return { action: scored[1]!.act, rngState };
      }
    }

    return { action: scored[0]!.act, rngState };
  }

  const drawAct = legal.find((a) => a.type === 'drawCard');
  if (drawAct) return { action: drawAct, rngState };

  const passAct = legal.find((a) => a.type === 'passAfterDraw');
  if (passAct) return { action: passAct, rngState };

  return { action: legal[0]!, rngState };
}

/**
 * Main pure, deterministic bot brain.
 * Always returns a legal action from the observation (falls back safely on any error).
 */
export function chooseBotAction(
  observation: BotObservation,
  memory: BotMemory,
  difficulty: BotDifficulty,
  rngState: number,
): BotDecisionResult {
  try {
    const res = chooseInternal(observation, memory, difficulty, rngState, false);
    return {
      action: res.action,
      memory,
      rngState: res.rngState,
      usedFallback: false,
    };
  } catch {
    const legal = getLegalActionsFromObservation(observation);
    return {
      action: legal[0] ?? null,
      memory,
      rngState,
      usedFallback: true,
    };
  }
}

/**
 * Conservative AFK autopilot built on the Normal brain.
 */
export function chooseAfkAction(
  observation: BotObservation,
  memory: BotMemory,
  rngState: number,
): BotDecisionResult {
  try {
    const res = chooseInternal(observation, memory, 'normal', rngState, true);
    return {
      action: res.action,
      memory,
      rngState: res.rngState,
      usedFallback: false,
    };
  } catch {
    const legal = getLegalActionsFromObservation(observation);
    return {
      action: legal[0] ?? null,
      memory,
      rngState,
      usedFallback: true,
    };
  }
}

/**
 * Human-like thinking delay in ms:
 * - Quick (500..900 ms) for obvious plays / No Mercy stacks
 * - Longer (up to ~2200 ms) for harder decisions
 */
export function computeBotDelayMs(
  obs: BotObservation,
  difficulty: BotDifficulty,
  rngState: number,
): { delayMs: number; rngState: number } {
  const isFastSituation = obs.pendingDraw !== null || obs.hand.length <= 2;
  const minMs = isFastSituation ? 500 : difficulty === 'hard' ? 850 : 600;
  const maxMs = isFastSituation ? 900 : difficulty === 'hard' ? 2100 : 1450;
  const step = nextInt(rngState, maxMs - minMs + 1);
  return { delayMs: minMs + step.value, rngState: step.rngState };
}
