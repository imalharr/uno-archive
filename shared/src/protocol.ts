import { z } from 'zod';
import {
  Action,
  ActiveColor,
  DARK_COLORS,
  GameEvent,
  GameView,
  LIGHT_COLORS,
  MODES,
  Mode,
  RoundScore,
  Settings,
} from './types.js';

export const REACTION_IDS = ['laugh', 'cry', 'fire', 'skull', 'clap', 'eyes', 'rage', 'gg'] as const;
export type ReactionId = (typeof REACTION_IDS)[number];

export const ERROR_CODES = [
  'ROOM_NOT_FOUND',
  'ROOM_FULL',
  'SERVER_FULL',
  'NAME_TAKEN',
  'NOT_HOST',
  'NOT_IN_ROOM',
  'NOT_YOUR_TURN',
  'ILLEGAL_ACTION',
  'GAME_IN_PROGRESS',
  'NOT_ENOUGH_PLAYERS',
  'INVALID_SETTINGS',
  'INVALID_TOKEN',
  'INVALID_TARGET',
  'RATE_LIMITED',
  'BAD_PAYLOAD',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type AckError = {
  ok: false;
  code: ErrorCode;
  message: string;
};

export type AckOk<T extends Record<string, unknown> = Record<string, never>> = {
  ok: true;
} & T;

export type AckResponse<T extends Record<string, unknown> = Record<string, never>> =
  | AckOk<T>
  | AckError;

// Control characters (ASCII 0x00-0x1F and 0x7F)
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_REGEX = /[\x00-\x1F\x7F]/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_GLOBAL = /[\x00-\x1F\x7F]/g;

export function hasControlChars(s: string): boolean {
  return CONTROL_CHAR_REGEX.test(s);
}

export function sanitizeRoomName(raw: string): string {
  const cleaned = raw.replace(CONTROL_CHAR_GLOBAL, '').replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned.slice(0, 24) : 'Untitled room';
}

export function sanitizeDisplayName(raw: string): string {
  return raw.replace(CONTROL_CHAR_GLOBAL, '').replace(/\s+/g, ' ').trim();
}

export function sanitizeChatText(raw: string): string {
  return raw.replace(CONTROL_CHAR_GLOBAL, '').trim();
}

const noControlString = z.string().refine((s) => !hasControlChars(s), {
  message: 'Control characters are not allowed',
});

function boundedNoControlString(min: number, max: number) {
  return z
    .string()
    .min(min)
    .max(max)
    .refine((s) => !hasControlChars(s), {
      message: 'Control characters are not allowed',
    });
}

export const ModeSchema = z.enum(MODES);

export const ActiveColorSchema = z.enum([...LIGHT_COLORS, ...DARK_COLORS] as [
  ActiveColor,
  ...ActiveColor[],
]);

export const StackingModeSchema = z.enum(['off', 'equalOrHigher', 'any']);
export const BotDifficultySchema = z.enum(['easy', 'normal', 'hard']);

export const SettingsSchema = z
  .object({
    startingHand: z.number().int().min(1).max(15),
    targetScore: z.number().int().min(0).max(5000),
    turnTimerSeconds: z.number().int().min(0).max(300),
    unoPenalty: z.number().int().min(1).max(10),
    stacking: StackingModeSchema,
    jumpIn: z.boolean(),
    sevenZero: z.boolean(),
    drawUntilPlayable: z.boolean(),
    forcePlayDrawn: z.boolean(),
    challengeEnabled: z.boolean(),
    mercyLimit: z.number().int().min(10).max(50),
    botDifficulty: BotDifficultySchema,
    botReactions: z.boolean(),
  })
  .strict();

export const PartialSettingsSchema = SettingsSchema.partial().strict();

export const DisplayNameSchema = noControlString
  .transform((s) => s.replace(/\s+/g, ' ').trim())
  .refine((s) => s.length >= 1 && s.length <= 16, {
    message: 'Display name must be 1 to 16 characters',
  });

export const RoomNameSchema = noControlString
  .transform((s) => s.replace(/\s+/g, ' ').trim())
  .refine((s) => s.length <= 24, {
    message: 'Room name must be at most 24 characters',
  });

export const RoomCodeSchema = noControlString
  .transform((s) => s.trim().toUpperCase())
  .refine((s) => /^[A-Z0-9]{5}$/.test(s), {
    message: 'Room code must be 5 alphanumeric characters',
  });

export const CreateRoomPayloadSchema = z
  .object({
    playerName: DisplayNameSchema,
    roomName: RoomNameSchema.optional(),
    mode: ModeSchema.optional(),
    maxSeats: z.number().int().min(2).max(10).optional(),
  })
  .strict();

export const JoinRoomPayloadSchema = z
  .object({
    code: RoomCodeSchema,
    playerName: DisplayNameSchema,
  })
  .strict();

export const ResumePayloadSchema = z
  .object({
    code: RoomCodeSchema,
    playerToken: boundedNoControlString(16, 128),
  })
  .strict();

export const LeaveRoomPayloadSchema = z.object({}).strict().optional();

export const UpdateSettingsPayloadSchema = z
  .object({
    settings: PartialSettingsSchema.optional(),
    maxSeats: z.number().int().min(2).max(10).optional(),
  })
  .strict();

export const SetModePayloadSchema = z
  .object({
    mode: ModeSchema,
  })
  .strict();

export const RenameRoomPayloadSchema = z
  .object({
    roomName: RoomNameSchema,
  })
  .strict();

export const SetBotsPayloadSchema = z
  .object({
    count: z.number().int().min(0).max(9),
  })
  .strict();

export const KickPlayerPayloadSchema = z
  .object({
    playerId: boundedNoControlString(1, 64),
  })
  .strict();

export const EmptyPayloadSchema = z.object({}).strict().optional();

export const SetAfkPayloadSchema = z
  .object({
    afk: z.boolean(),
  })
  .strict();

export const ChatPayloadSchema = z
  .object({
    text: noControlString
      .transform((s) => s.trim())
      .refine((s) => s.length >= 1 && s.length <= 200, {
        message: 'Chat message must be 1 to 200 characters',
      }),
  })
  .strict();

export const ReactionPayloadSchema = z
  .object({
    reactionId: z.enum(REACTION_IDS),
  })
  .strict();

export const EngineActionPayloadSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('playCard'),
      cardId: z.number().int().positive(),
      chosenColor: ActiveColorSchema.optional(),
      swapTargetId: boundedNoControlString(1, 64).optional(),
    })
    .strict(),
  z.object({ type: z.literal('drawCard') }).strict(),
  z.object({ type: z.literal('passAfterDraw') }).strict(),
  z.object({ type: z.literal('chooseColor'), color: ActiveColorSchema }).strict(),
  z
    .object({
      type: z.literal('chooseSwapTarget'),
      targetPlayerId: boundedNoControlString(1, 64),
    })
    .strict(),
  z.object({ type: z.literal('challenge') }).strict(),
  z.object({ type: z.literal('declineChallenge') }).strict(),
  z.object({ type: z.literal('callUno') }).strict(),
  z
    .object({
      type: z.literal('catchUno'),
      targetPlayerId: boundedNoControlString(1, 64),
    })
    .strict(),
  z
    .object({
      type: z.literal('jumpIn'),
      cardId: z.number().int().positive(),
      chosenColor: ActiveColorSchema.optional(),
      swapTargetId: boundedNoControlString(1, 64).optional(),
    })
    .strict(),
]);

export type ClientActionIntent = z.infer<typeof EngineActionPayloadSchema>;

export function toEngineAction(playerId: string, intent: ClientActionIntent): Action {
  return { ...intent, playerId } as Action;
}

export interface RoomSeatView {
  id: string;
  name: string;
  isBot: boolean;
  connected: boolean;
  afk: boolean;
  isHost: boolean;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  playerName: string;
  text: string;
  timestamp: number;
}

export interface ReactionBroadcast {
  playerId: string;
  playerName: string;
  reactionId: ReactionId;
  timestamp: number;
}

export type PlayerNoticeKind =
  | 'joined'
  | 'left'
  | 'disconnected'
  | 'reconnected'
  | 'kicked'
  | 'afkOn'
  | 'afkOff'
  | 'autoAfk'
  | 'hostChanged';

export interface PlayerNotice {
  kind: PlayerNoticeKind;
  playerId: string;
  playerName: string;
  timestamp: number;
  afkSummary?: {
    cardsPlayed: number;
    cardsDrawn: number;
  };
}

export interface RoomStatePayload {
  code: string;
  name: string;
  mode: Mode;
  settings: Settings;
  maxSeats: number;
  botCount: number;
  hostId: string | null;
  status: 'lobby' | 'playing';
  seats: RoomSeatView[];
  chatHistory?: ChatMessage[];
}

export interface GameStatePayload {
  seq: number;
  serverTime: number;
  turnDeadline: number | null;
  view: GameView;
}

export interface EventsPayload {
  seq: number;
  events: GameEvent[];
}

export interface RoundOverPayload {
  seq: number;
  round: number;
  winnerId: string;
  pointsAwarded: number;
  scores: Record<string, number>;
  roundHistory: RoundScore[];
  nextRoundDeadline: number | null;
}

export interface MatchOverPayload {
  seq: number;
  winnerId: string;
  scores: Record<string, number>;
  roundHistory: RoundScore[];
}

export interface ClientToServerEvents {
  createRoom: (
    payload: z.input<typeof CreateRoomPayloadSchema>,
    ack: (res: AckResponse<{ code: string; playerId: string; playerToken: string }>) => void,
  ) => void;
  joinRoom: (
    payload: z.input<typeof JoinRoomPayloadSchema>,
    ack: (res: AckResponse<{ code: string; playerId: string; playerToken: string }>) => void,
  ) => void;
  resume: (
    payload: z.input<typeof ResumePayloadSchema>,
    ack: (res: AckResponse<{ code: string; playerId: string }>) => void,
  ) => void;
  leaveRoom: (payload: Record<string, never> | undefined, ack: (res: AckResponse) => void) => void;
  updateSettings: (
    payload: z.input<typeof UpdateSettingsPayloadSchema>,
    ack: (res: AckResponse) => void,
  ) => void;
  setMode: (
    payload: z.input<typeof SetModePayloadSchema>,
    ack: (res: AckResponse) => void,
  ) => void;
  renameRoom: (
    payload: z.input<typeof RenameRoomPayloadSchema>,
    ack: (res: AckResponse) => void,
  ) => void;
  setBots: (
    payload: z.input<typeof SetBotsPayloadSchema>,
    ack: (res: AckResponse) => void,
  ) => void;
  kickPlayer: (
    payload: z.input<typeof KickPlayerPayloadSchema>,
    ack: (res: AckResponse) => void,
  ) => void;
  startGame: (payload: Record<string, never> | undefined, ack: (res: AckResponse) => void) => void;
  action: (payload: ClientActionIntent, ack: (res: AckResponse) => void) => void;
  setAfk: (
    payload: z.input<typeof SetAfkPayloadSchema>,
    ack: (res: AckResponse) => void,
  ) => void;
  nextRound: (payload: Record<string, never> | undefined, ack: (res: AckResponse) => void) => void;
  rematch: (payload: Record<string, never> | undefined, ack: (res: AckResponse) => void) => void;
  chat: (payload: z.input<typeof ChatPayloadSchema>, ack: (res: AckResponse) => void) => void;
  reaction: (
    payload: z.input<typeof ReactionPayloadSchema>,
    ack: (res: AckResponse) => void,
  ) => void;
  requestSync: (
    payload: Record<string, never> | undefined,
    ack: (res: AckResponse) => void,
  ) => void;
}

export interface ServerToClientEvents {
  roomState: (payload: RoomStatePayload) => void;
  gameState: (payload: GameStatePayload) => void;
  events: (payload: EventsPayload) => void;
  chatMessage: (payload: ChatMessage) => void;
  reaction: (payload: ReactionBroadcast) => void;
  playerNotice: (payload: PlayerNotice) => void;
  roundOver: (payload: RoundOverPayload) => void;
  matchOver: (payload: MatchOverPayload) => void;
  kicked: (payload: { reason: string }) => void;
}
