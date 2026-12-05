import type { Color } from 'chessops/types';

export interface Stage {
  /** Moves to make before the next stage starts. 0 = the rest of the game. */
  moves: number;
  base: number; // ms added when the stage starts
  inc: number; // ms: increment (fischer) or delay (bronstein, delay)
}

export type ClockMode = 'fischer' | 'bronstein' | 'delay';

export type TimeControl = { type: 'unlimited' } | { type: 'timed'; mode: ClockMode; stages: Stage[] };

export interface ClockState {
  remaining: Record<Color, number>;
  stage: Record<Color, number>;
  stageMoves: Record<Color, number>;
  /** Whose turn is being timed. */
  running: Color | null;
  /** Time already used in the current turn, up to `since`. */
  used: number;
  /** Timestamp counting started from; a future value holds the clock; null freezes it. */
  since: number | null;
}

export const timed = (minutes: number, incSeconds: number, mode: ClockMode = 'fischer'): TimeControl => ({
  type: 'timed',
  mode,
  stages: [{ moves: 0, base: minutes * 60_000, inc: incSeconds * 1000 }],
});

export const PRESETS: { label: string; category: string; tc: TimeControl }[] = [
  { label: '1+0', category: 'Bullet', tc: timed(1, 0) },
  { label: '2+1', category: 'Bullet', tc: timed(2, 1) },
  { label: '3+0', category: 'Blitz', tc: timed(3, 0) },
  { label: '3+2', category: 'Blitz', tc: timed(3, 2) },
  { label: '5+3', category: 'Blitz', tc: timed(5, 3) },
  { label: '10+0', category: 'Rapid', tc: timed(10, 0) },
  { label: '10+5', category: 'Rapid', tc: timed(10, 5) },
  { label: '15+10', category: 'Rapid', tc: timed(15, 10) },
  { label: '30+0', category: 'Classical', tc: timed(30, 0) },
  { label: '60+30', category: 'Classical', tc: timed(60, 30) },
  {
    label: '40/90 + 30, +30s',
    category: 'Classical',
    tc: { type: 'timed', mode: 'fischer', stages: [{ moves: 40, base: 5_400_000, inc: 30_000 }, { moves: 0, base: 1_800_000, inc: 30_000 }] },
  },
  { label: 'Unlimited', category: 'Casual', tc: { type: 'unlimited' } },
];

export function newClock(tc: TimeControl): ClockState | null {
  if (tc.type === 'unlimited') return null;
  const base = tc.stages[0]!.base;
  return {
    remaining: { white: base, black: base },
    stage: { white: 0, black: 0 },
    stageMoves: { white: 0, black: 0 },
    running: null,
    used: 0,
    since: null,
  };
}

const usedNow = (c: ClockState, now: number) => c.used + (c.since === null ? 0 : Math.max(0, now - c.since));

const incOf = (c: ClockState, tc: TimeControl, color: Color) =>
  tc.type === 'timed' ? tc.stages[c.stage[color]]!.inc : 0;

/** Time to be deducted for the current turn (simple delay forgives the first `inc` ms). */
function charge(c: ClockState, tc: TimeControl, color: Color, now: number): number {
  const used = usedNow(c, now);
  return tc.type === 'timed' && tc.mode === 'delay' ? Math.max(0, used - incOf(c, tc, color)) : used;
}

export function remainingAt(c: ClockState, tc: TimeControl, color: Color, now: number): number {
  return Math.max(0, c.remaining[color] - (c.running === color ? charge(c, tc, color, now) : 0));
}

/** Unspent simple delay for the running side. */
export function delayLeft(c: ClockState, tc: TimeControl, now: number): number {
  if (!c.running || tc.type !== 'timed' || tc.mode !== 'delay') return 0;
  return Math.max(0, incOf(c, tc, c.running) - usedNow(c, now));
}

export const isFlagged = (c: ClockState, tc: TimeControl, now: number) =>
  c.running !== null && c.remaining[c.running] - charge(c, tc, c.running, now) <= 0;

export function startTurn(c: ClockState, color: Color, now: number): void {
  c.running = color;
  c.used = 0;
  c.since = now;
}

export function stopClock(c: ClockState, tc: TimeControl, now: number): void {
  if (c.running) c.remaining[c.running] = remainingAt(c, tc, c.running, now);
  c.running = null;
  c.used = 0;
  c.since = null;
}

/** Freeze the clock until `resumeAt` (undefined = until further notice). */
export function holdClock(c: ClockState, now: number, resumeAt?: number): void {
  c.used = usedNow(c, now);
  c.since = resumeAt === undefined ? null : Math.max(now, resumeAt);
}

export function resumeClock(c: ClockState, now: number): void {
  c.used = usedNow(c, now);
  c.since = now;
}

/**
 * `color` completes a move: deducts time, adds increment/stage time.
 * Returns false if the flag had already fallen (nothing is added then).
 * A side that is not being timed (the first moves of a game) still counts toward stage move numbers.
 */
export function completeMove(c: ClockState, tc: TimeControl, color: Color, now: number): boolean {
  if (tc.type !== 'timed') return true;
  if (c.running === color) {
    const used = usedNow(c, now);
    const left = c.remaining[color] - charge(c, tc, color, now);
    if (left <= 0) {
      c.remaining[color] = 0;
      return false;
    }
    const inc = incOf(c, tc, color);
    c.remaining[color] = left + (tc.mode === 'fischer' ? inc : tc.mode === 'bronstein' ? Math.min(used, inc) : 0);
    c.running = null;
    c.used = 0;
    c.since = null;
  }
  const stage = tc.stages[c.stage[color]]!;
  c.stageMoves[color]++;
  if (stage.moves > 0 && c.stageMoves[color] >= stage.moves) {
    const next = Math.min(c.stage[color] + 1, tc.stages.length - 1);
    c.stage[color] = next;
    c.stageMoves[color] = 0;
    c.remaining[color] += tc.stages[next]!.base;
  }
  return true;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, ms);
  const hours = Math.floor(total / 3_600_000);
  const minutes = Math.floor((total % 3_600_000) / 60_000);
  const seconds = Math.floor((total % 60_000) / 1000);
  const ss = String(seconds).padStart(2, '0');
  if (hours) return `${hours}:${String(minutes).padStart(2, '0')}:${ss}`;
  if (total < 20_000) return `${minutes}:${ss}.${Math.floor((total % 1000) / 100)}`;
  return `${minutes}:${ss}`;
}

export function describeTimeControl(tc: TimeControl): string {
  if (tc.type === 'unlimited') return 'Unlimited';
  const stages = tc.stages
    .map(s => `${s.moves ? `${s.moves}/` : ''}${+(s.base / 60_000).toFixed(2)}+${s.inc / 1000}`)
    .join(' then ');
  return tc.mode === 'fischer' ? stages : `${stages} (${tc.mode === 'delay' ? 'delay' : 'Bronstein'})`;
}

/** PGN TimeControl header. */
export function pgnTimeControl(tc: TimeControl): string {
  if (tc.type === 'unlimited') return '-';
  return tc.stages.map(s => `${s.moves ? `${s.moves}/` : ''}${s.base / 1000}${s.inc ? `+${s.inc / 1000}` : ''}`).join(':');
}
