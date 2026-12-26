// Friend codes and the messages two devices exchange about a challenge. Anything received is checked.
import { CODE_ALPHABET, CODE_LENGTH, cleanName, normalizeCode } from './protocol';

export const FRIEND_CODE_LENGTH = 10;

export interface Friend {
  code: string;
  name: string;
}

export interface Challenge {
  from: Friend;
  /** The online room to join. */
  room: string;
  /** Time control, in words. */
  clock: string;
}

export type Answer = 'accept' | 'decline' | 'busy';

export function makeCode(random: (bytes: Uint8Array) => Uint8Array): string {
  return [...random(new Uint8Array(FRIEND_CODE_LENGTH))].map(n => CODE_ALPHABET[n % CODE_ALPHABET.length]).join('');
}

/** As shown: ABCDE-FGHJK. */
export const showCode = (code: string) => `${code.slice(0, 5)}-${code.slice(5)}`;

const fits = (value: unknown, length: number): value is string =>
  typeof value === 'string' && value.length === length && [...value].every(c => CODE_ALPHABET.includes(c));

export function friendCode(typed: string): string | null {
  const code = normalizeCode(typed);
  return fits(code, FRIEND_CODE_LENGTH) ? code : null;
}

export function readChallenge(data: unknown): Challenge | null {
  const m = data as { t?: unknown; from?: { code?: unknown; name?: unknown }; room?: unknown; clock?: unknown } | null;
  if (m?.t !== 'challenge' || !fits(m.from?.code, FRIEND_CODE_LENGTH) || !fits(m.room, CODE_LENGTH)) return null;
  if (typeof m.from.name !== 'string' || typeof m.clock !== 'string') return null;
  return { from: { code: m.from.code, name: cleanName(m.from.name) || 'A player' }, room: m.room, clock: m.clock.slice(0, 40) };
}
