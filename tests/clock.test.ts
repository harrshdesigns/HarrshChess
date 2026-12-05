import { describe, expect, it } from 'vitest';
import { completeMove, holdClock, isFlagged, newClock, remainingAt, resumeClock, startTurn, timed, type TimeControl } from '../shared/clock';

const clockFor = (tc: TimeControl) => {
  const c = newClock(tc)!;
  startTurn(c, 'white', 0);
  return c;
};

describe('clocks', () => {
  it('Fischer adds the increment after the move', () => {
    const tc = timed(1, 5);
    const c = clockFor(tc);
    expect(completeMove(c, tc, 'white', 10_000)).toBe(true);
    expect(c.remaining.white).toBe(55_000);
  });
  it('Bronstein returns at most the time used', () => {
    const tc = timed(1, 5, 'bronstein');
    const a = clockFor(tc);
    completeMove(a, tc, 'white', 2000);
    expect(a.remaining.white).toBe(60_000);
    const b = clockFor(tc);
    completeMove(b, tc, 'white', 8000);
    expect(b.remaining.white).toBe(57_000);
  });
  it('simple delay does not tick during the delay', () => {
    const tc = timed(1, 5, 'delay');
    const c = clockFor(tc);
    expect(remainingAt(c, tc, 'white', 4000)).toBe(60_000);
    expect(remainingAt(c, tc, 'white', 7000)).toBe(58_000);
    completeMove(c, tc, 'white', 3000);
    expect(c.remaining.white).toBe(60_000);
  });
  it('multi-stage adds time after the move target', () => {
    const tc: TimeControl = { type: 'timed', mode: 'fischer', stages: [{ moves: 2, base: 60_000, inc: 0 }, { moves: 0, base: 30_000, inc: 1000 }] };
    const c = clockFor(tc);
    completeMove(c, tc, 'white', 1000);
    startTurn(c, 'white', 1000);
    completeMove(c, tc, 'white', 2000);
    expect(c.remaining.white).toBe(88_000);
    startTurn(c, 'white', 2000);
    completeMove(c, tc, 'white', 3000);
    expect(c.remaining.white).toBe(88_000);
  });
  it('flags, and a late move is refused', () => {
    const tc = timed(1, 5);
    const c = clockFor(tc);
    expect(isFlagged(c, tc, 59_999)).toBe(false);
    expect(isFlagged(c, tc, 60_000)).toBe(true);
    expect(completeMove(c, tc, 'white', 61_000)).toBe(false);
    expect(c.remaining.white).toBe(0);
  });
  it('unlimited has no clock', () => expect(newClock({ type: 'unlimited' })).toBeNull());
  it('hold pauses the clock until the resume time', () => {
    const tc = timed(1, 0);
    const c = clockFor(tc);
    holdClock(c, 10_000, 40_000);
    expect(remainingAt(c, tc, 'white', 30_000)).toBe(50_000);
    expect(remainingAt(c, tc, 'white', 45_000)).toBe(45_000);
    holdClock(c, 45_000);
    expect(remainingAt(c, tc, 'white', 999_000)).toBe(45_000);
    resumeClock(c, 999_000);
    expect(remainingAt(c, tc, 'white', 1_000_000)).toBe(44_000);
  });
});
