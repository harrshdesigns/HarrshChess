import type { Color } from 'chessops/types';
import type { TimeControl } from './clock';
import type { ClaimType, GameResult, MoveRecord } from './game';
import { VARIANT_IDS, type VariantId } from './variants';

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
export const CODE_LENGTH = 6;
export const MAX_CHAT = 300;
export const MAX_NAME = 24;

/** Chess titles a profile can wear. They are self-chosen, not verified. */
export const TITLES = ['GM', 'IM', 'FM', 'CM', 'NM', 'WGM', 'WIM', 'WFM', 'WCM'] as const;
export type Title = (typeof TITLES)[number];
export const asTitle = (v: unknown): Title | undefined => TITLES.find(t => t === v);

export interface RoomOptions {
  /** Colour of the person creating the room. */
  color: Color | 'random';
  timeControl: TimeControl;
  variant: VariantId;
  rated: boolean;
  /** Seconds a player's clock waits after they disconnect (per game). */
  graceSec: number;
  startFen?: string;
  chess960?: number;
}

export const GAME_ACTIONS = [
  'resign', 'offerDraw', 'acceptDraw', 'declineDraw', 'claimDraw', 'requestTakeback', 'acceptTakeback',
  'declineTakeback', 'abort', 'rematch', 'declineRematch', 'addTime',
] as const;
export type GameAction = (typeof GAME_ACTIONS)[number];

export type ClientMessage =
  | { t: 'create'; name: string; title?: Title; options: RoomOptions }
  | { t: 'join'; code: string; name: string; title?: Title; token?: string; spectate?: boolean }
  | { t: 'move'; uci: string; ply: number }
  | { t: 'action'; action: GameAction }
  | { t: 'chat'; text: string }
  | { t: 'leave' };

export type Role = Color | 'spectator';

export interface ChatLine {
  from: string;
  role: Role | 'system';
  text: string;
  at: number;
}

export interface RoomState {
  code: string;
  options: RoomOptions;
  status: 'waiting' | 'playing' | 'over';
  players: Record<Color, { name: string; title?: Title; score: number } | null>;
  gameNumber: number;
  initialFen: string;
  moves: MoveRecord[];
  result: GameResult | null;
  clock: { white: number; black: number; running: Color | null; delay: number; hold: number | null } | null;
  offers: { draw: Color | null; takeback: Color | null; rematch: Color[] };
  claim: ClaimType | null;
  chat: ChatLine[];
  /** True while a LAN game is live: engine, hints and opening names are off for everyone in the room. */
  fairPlay: boolean;
  /** Both players left: the game is paused until both are back. */
  adjourned: boolean;
  savedGameId: string | null;
}

/** An unfinished game listed in the lobby. */
export interface OpenRoom {
  code: string;
  variant: VariantId;
  timeControl: TimeControl;
  status: 'waiting' | 'playing';
  white: string | null;
  black: string | null;
  /** The asking device's seat, if it has one. */
  you: Color | null;
  plies: number;
  touchedAt: number;
  connected: number;
}

export interface Presence {
  players: Record<Color, { connected: boolean; ping: number | null; grace: number }>;
  spectators: number;
}

export type ErrorCode =
  | 'bad-message' | 'no-room' | 'rate-limited' | 'not-host' | 'not-allowed' | 'illegal-move' | 'bad-options';

export type ServerMessage =
  | { t: 'joined'; code: string; token: string; role: Role }
  | { t: 'state'; state: RoomState; role: Role }
  | { t: 'presence'; presence: Presence }
  | { t: 'error'; code: ErrorCode; message: string }
  /** Another connection took over this seat. */
  | { t: 'replaced' };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown, max: number, min = 0): v is string =>
  typeof v === 'string' && v.length <= max && v.length >= min;
const isInt = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

export function cleanName(name: string): string {
  // eslint-disable-next-line no-control-regex
  return name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, MAX_NAME);
}

export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function parseTimeControl(v: unknown): TimeControl | null {
  if (!isObject(v)) return null;
  if (v.type === 'unlimited') return { type: 'unlimited' };
  if (v.type !== 'timed' || !['fischer', 'bronstein', 'delay'].includes(v.mode as string)) return null;
  if (!Array.isArray(v.stages) || v.stages.length < 1 || v.stages.length > 4) return null;
  const stages = [];
  for (const s of v.stages) {
    if (!isObject(s) || !isInt(s.moves, 0, 200) || !isInt(s.base, 0, 86_400_000) || !isInt(s.inc, 0, 600_000)) return null;
    stages.push({ moves: s.moves, base: s.base, inc: s.inc });
  }
  if (stages[0]!.base < 1000) return null;
  return { type: 'timed', mode: v.mode as 'fischer' | 'bronstein' | 'delay', stages };
}

export function parseRoomOptions(v: unknown): RoomOptions | null {
  if (!isObject(v)) return null;
  const timeControl = parseTimeControl(v.timeControl);
  if (!timeControl) return null;
  if (!['white', 'black', 'random'].includes(v.color as string)) return null;
  if (!VARIANT_IDS.includes(v.variant as VariantId)) return null;
  if (typeof v.rated !== 'boolean' || !isInt(v.graceSec, 0, 3600)) return null;
  if (v.startFen !== undefined && !isString(v.startFen, 200)) return null;
  if (v.chess960 !== undefined && !isInt(v.chess960, 0, 959)) return null;
  const options: RoomOptions = {
    color: v.color as RoomOptions['color'],
    timeControl,
    variant: v.variant as VariantId,
    rated: v.rated,
    graceSec: v.graceSec,
  };
  if (v.startFen) options.startFen = v.startFen;
  if (v.chess960 !== undefined) options.chess960 = v.chess960;
  return options;
}

/** Validates an incoming message. Returns null for anything that is not exactly understood. */
export function parseClientMessage(raw: string): ClientMessage | null {
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(m)) return null;
  switch (m.t) {
    case 'create': {
      const options = parseRoomOptions(m.options);
      return isString(m.name, 100) && options ? { t: 'create', name: cleanName(m.name), title: asTitle(m.title), options } : null;
    }
    case 'join':
      if (!isString(m.code, 16, 1) || !isString(m.name, 100)) return null;
      if (m.token !== undefined && !isString(m.token, 64)) return null;
      return { t: 'join', code: normalizeCode(m.code), name: cleanName(m.name), title: asTitle(m.title), token: m.token as string | undefined, spectate: m.spectate === true };
    case 'move':
      return isString(m.uci, 6, 4) && isInt(m.ply, 0, 5000) ? { t: 'move', uci: m.uci, ply: m.ply } : null;
    case 'action':
      return GAME_ACTIONS.includes(m.action as GameAction) ? { t: 'action', action: m.action as GameAction } : null;
    case 'chat':
      return isString(m.text, MAX_CHAT, 1) ? { t: 'chat', text: m.text } : null;
    case 'leave':
      return { t: 'leave' };
    default:
      return null;
  }
}
