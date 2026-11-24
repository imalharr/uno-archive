import {
  Action,
  ActiveColor,
  BotDifficulty,
  CardFace,
  Mode,
  PendingDraw,
  Phase,
  PlayerPublicView,
  Settings,
  Side,
} from '../types.js';

/**
 * Visible card in a bot's hand. In UNO Flip, only the active face is present —
 * the opposite face is stripped so the bot can never peek.
 */
export interface ObservedCard {
  id: number;
  face: CardFace;
}

/**
 * Pure observation built strictly from `viewFor(state, botId)`.
 * Contains zero hidden information (no other hands, no draw pile order, no Flip backs).
 */
export interface BotObservation {
  botId: string;
  mode: Mode;
  settings: Settings;
  hand: ObservedCard[];
  players: PlayerPublicView[];
  drawPileCount: number;
  topDiscardFace: CardFace | null;
  discardPileCount: number;
  direction: 1 | -1;
  currentPlayerId: string;
  currentColor: ActiveColor;
  currentSide: Side;
  pendingDraw: PendingDraw | null;
  pendingChallenge: {
    offenderId: string;
    challengerId: string;
    cardKind: 'wildDraw' | 'wildDrawColor';
    chosenColor: ActiveColor;
    drawCount: number;
  } | null;
  pendingColorChoicePlayerId: string | null;
  pendingSwapPlayerId: string | null;
  phase: Phase;
  drawnPlayableCardId: number | null;
  unoVulnerablePlayerId: string | null;
  scores: Record<string, number>;
  roundNumber: number;
}

/**
 * Plain-JSON memory built solely from the public `events` stream.
 */
export interface BotMemory {
  /** Colors each player recently drew on (strong signal they lack that color). */
  lackedColors: Record<string, ActiveColor[]>;
  /** Approximate count of cards played per color since last reshuffle. */
  playedByColor: Record<string, number>;
  /** Players who recently gained 4+ cards in a single event. */
  recentBigGains: Record<string, number>;
  /** Total turns observed. */
  turnsObserved: number;
}

export interface BotDecisionResult {
  action: Action | null;
  memory: BotMemory;
  rngState: number;
  usedFallback: boolean;
}

export type { BotDifficulty };
