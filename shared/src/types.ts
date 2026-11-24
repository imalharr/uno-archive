export const MODES = ['classic', 'flip', 'nomercy'] as const;
export type Mode = (typeof MODES)[number];

export const LIGHT_COLORS = ['red', 'yellow', 'green', 'blue'] as const;
export type LightColor = (typeof LIGHT_COLORS)[number];

export const DARK_COLORS = ['pink', 'teal', 'orange', 'purple'] as const;
export type DarkColor = (typeof DARK_COLORS)[number];

export type ActiveColor = LightColor | DarkColor;
export type CardColor = ActiveColor | 'wild';

export type Side = 'light' | 'dark';

export type CardKind =
  | 'number'
  | 'skip'
  | 'reverse'
  | 'draw'
  | 'wild'
  | 'wildDraw'
  | 'flip'
  | 'skipEveryone'
  | 'wildDrawColor'
  | 'discardAll'
  | 'colorRoulette'
  | 'wildReverseDraw4';

export interface CardFace {
  color: CardColor;
  kind: CardKind;
  value?: number;
}

export interface Card {
  id: number;
  light: CardFace;
  dark?: CardFace;
}

export type StackingMode = 'off' | 'equalOrHigher' | 'any';
export type BotDifficulty = 'easy' | 'normal' | 'hard';

export interface Settings {
  startingHand: number;
  targetScore: number;
  turnTimerSeconds: number;
  unoPenalty: number;
  stacking: StackingMode;
  jumpIn: boolean;
  sevenZero: boolean;
  drawUntilPlayable: boolean;
  forcePlayDrawn: boolean;
  challengeEnabled: boolean;
  mercyLimit: number;
  botDifficulty: BotDifficulty;
  botReactions: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  startingHand: 7,
  targetScore: 500,
  turnTimerSeconds: 45,
  unoPenalty: 2,
  stacking: 'off',
  jumpIn: false,
  sevenZero: false,
  drawUntilPlayable: false,
  forcePlayDrawn: false,
  challengeEnabled: true,
  mercyLimit: 25,
  botDifficulty: 'normal',
  botReactions: true,
};

export interface PlayerConfig {
  id: string;
  name: string;
  isBot?: boolean;
  afk?: boolean;
  connected?: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  hand: Card[];
  isBot: boolean;
  afk: boolean;
  eliminated: boolean;
  connected: boolean;
}

export type Phase =
  | 'play'
  | 'chooseColor'
  | 'challengeWindow'
  | 'chooseSwapTarget'
  | 'roundOver'
  | 'matchOver';

export interface PendingDraw {
  count: number;
  minValue: number;
  sourceKind: CardKind;
}

export interface PendingChallenge {
  offenderId: string;
  challengerId: string;
  cardKind: 'wildDraw' | 'wildDrawColor';
  chosenColor: ActiveColor;
  previousColor: ActiveColor;
  offenderHadMatchingColor: boolean;
  drawCount: number;
}

export interface PendingColorChoice {
  playerId: string;
  reason: 'wild' | 'wildDraw' | 'wildDrawColor' | 'wildReverseDraw4' | 'colorRoulette' | 'firstCard';
  playedByPlayerId: string;
  cardKind: CardKind;
  previousColor: ActiveColor;
  offenderHadMatchingColor: boolean;
  drawCount: number;
}

export interface RoundScore {
  round: number;
  winnerId: string;
  pointsAwarded: number;
  totalsAfterRound: Record<string, number>;
}

export interface GameState {
  mode: Mode;
  settings: Settings;
  players: PlayerState[];
  drawPile: Card[];
  discardPile: Card[];
  setAside: Card[];
  direction: 1 | -1;
  currentPlayerIndex: number;
  currentColor: ActiveColor;
  currentSide: Side;
  pendingDraw: PendingDraw | null;
  pendingChallenge: PendingChallenge | null;
  pendingColorChoice: PendingColorChoice | null;
  pendingSwapPlayerId: string | null;
  phase: Phase;
  drawnPlayableCardId: number | null;
  unoVulnerablePlayerId: string | null;
  scores: Record<string, number>;
  roundHistory: RoundScore[];
  roundNumber: number;
  roundWinnerId: string | null;
  matchWinnerId: string | null;
  rngState: number;
}

export type Action =
  | {
      type: 'playCard';
      playerId: string;
      cardId: number;
      chosenColor?: ActiveColor;
      swapTargetId?: string;
    }
  | { type: 'drawCard'; playerId: string }
  | { type: 'passAfterDraw'; playerId: string }
  | { type: 'chooseColor'; playerId: string; color: ActiveColor }
  | { type: 'chooseSwapTarget'; playerId: string; targetPlayerId: string }
  | { type: 'challenge'; playerId: string }
  | { type: 'declineChallenge'; playerId: string }
  | { type: 'callUno'; playerId: string }
  | { type: 'catchUno'; playerId: string; targetPlayerId: string }
  | {
      type: 'jumpIn';
      playerId: string;
      cardId: number;
      chosenColor?: ActiveColor;
      swapTargetId?: string;
    };

export type GameEvent =
  | { type: 'cardPlayed'; playerId: string; card: Card; face: CardFace; jumpIn?: boolean }
  | { type: 'cardsDrawn'; playerId: string; count: number; reason: string }
  | { type: 'playerSkipped'; playerId: string }
  | { type: 'directionReversed'; direction: 1 | -1 }
  | { type: 'sideFlipped'; side: Side; newColor: ActiveColor }
  | { type: 'colorChosen'; playerId: string; color: ActiveColor }
  | { type: 'handsSwapped'; playerAId: string; playerBId: string }
  | { type: 'handsPassed'; direction: 1 | -1 }
  | { type: 'unoCalled'; playerId: string }
  | { type: 'unoCaught'; catcherId: string; targetId: string; penalty: number }
  | {
      type: 'challengeResolved';
      challengerId: string;
      offenderId: string;
      guilty: boolean;
      drawnById: string;
      cardsDrawn: number;
    }
  | { type: 'playerEliminated'; playerId: string; cardCount: number }
  | { type: 'discardAll'; playerId: string; color: ActiveColor; extraCount: number }
  | { type: 'colorRouletteResolved'; playerId: string; color: ActiveColor; cardsDrawn: number }
  | { type: 'reshuffled'; count: number }
  | { type: 'roundOver'; round: number; winnerId: string; points: number }
  | { type: 'matchOver'; winnerId: string; scores: Record<string, number> };

export interface ActionError {
  ok: false;
  code:
    | 'INVALID_PHASE'
    | 'NOT_YOUR_TURN'
    | 'PLAYER_NOT_FOUND'
    | 'PLAYER_ELIMINATED'
    | 'CARD_NOT_IN_HAND'
    | 'ILLEGAL_CARD'
    | 'INVALID_COLOR'
    | 'INVALID_TARGET'
    | 'CANNOT_PASS'
    | 'CANNOT_DRAW'
    | 'NO_UNO_VULNERABLE'
    | 'JUMP_IN_DISABLED';
  message: string;
}

export interface ActionSuccess {
  ok: true;
  state: GameState;
  events: GameEvent[];
}

export type ActionResult = ActionSuccess | ActionError;

export interface PlayerPublicView {
  id: string;
  name: string;
  cardCount: number;
  isBot: boolean;
  afk: boolean;
  eliminated: boolean;
  connected: boolean;
}

export interface GameView {
  mode: Mode;
  settings: Settings;
  viewerId: string;
  hand: Card[];
  players: PlayerPublicView[];
  drawPileCount: number;
  topDiscard: Card | null;
  recentDiscards: Card[];
  discardPileCount: number;
  setAsideCount: number;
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
  roundHistory: RoundScore[];
  roundNumber: number;
  roundWinnerId: string | null;
  matchWinnerId: string | null;
}
