import { describe, expect, it } from 'vitest';
import { lanUrl } from '../shared/lan';
import { awards, dayBefore, myColors, solveDaily, streakNow } from '../shared/training';

describe('training', () => {
  it('counts a streak day by day and drops it after a missed day', () => {
    const one = solveDaily({ last: '', streak: 0, best: 0 }, '2026-02-28');
    const two = solveDaily(one, '2026-03-01');
    expect(two).toEqual({ last: '2026-03-01', streak: 2, best: 2 });
    expect(solveDaily(two, '2026-03-01')).toBe(two);
    expect(streakNow(two, '2026-03-02')).toBe(2);
    expect(streakNow(two, '2026-03-03')).toBe(0);
    expect(dayBefore('2026-01-01')).toBe('2025-12-31');
  });

  it('keeps the mistakes of the player, not of the bot', () => {
    expect(myColors({ white: 'Ana', black: 'Bo' }, 'Bo')).toEqual(['black']);
    expect(myColors({ white: 'Ana', black: 'Bo' }, '')).toEqual(['white', 'black']);
  });

  it('marks awards as they are earned', () => {
    const all = awards({ games: 30, wins: 1, botsBeaten: 0, puzzles: 0, streak: 0, rush: 0, lessons: 0, fixed: 0 });
    expect(all.filter(a => a.done).map(a => a.name)).toEqual(['First game', 'Regular', 'First win']);
  });

  it('accepts only addresses on a home network', () => {
    expect(lanUrl('192.168.1.10')).toBe('http://192.168.1.10:3000');
    expect(lanUrl('http://10.0.0.5:4000/')).toBe('http://10.0.0.5:4000');
    for (const bad of ['8.8.8.8', 'example.com', '192.168.1.999', '']) expect(lanUrl(bad)).toBeNull();
  });
});
