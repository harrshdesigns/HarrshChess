import { describe, expect, it } from 'vitest';
import { BOTS, botById, botPgnName, botSearch, isBotName, chooseMove } from '../shared/bots';
import { legalMove } from '../shared/game';
import { createPosition, initialFen } from '../shared/variants';

const start = () => createPosition('standard', initialFen('standard'));
const lines = [
  { score: { cp: 30 }, pv: ['e2e4'] },
  { score: { cp: -900 }, pv: ['g2g4'] },
];

describe('bots', () => {
  it('has unique ids and rises in rating', () => {
    expect(new Set(BOTS.map(b => b.id)).size).toBe(BOTS.length);
    expect(BOTS.map(b => b.elo)).toEqual([...BOTS.map(b => b.elo)].sort((a, b) => a - b));
  });

  it('only asks Stockfish for ratings it supports', () => {
    for (const bot of BOTS.filter(b => !b.weak && b.id !== 'stockfish')) {
      expect(botSearch(bot).options.UCI_Elo).toBeGreaterThanOrEqual(1320);
      expect(botSearch(bot).options.UCI_Elo).toBeLessThanOrEqual(3190);
    }
    expect(botSearch(botById('stockfish')).options.UCI_LimitStrength).toBe(false);
  });

  it('keeps bot games out of the player lists', () => {
    expect(isBotName(botPgnName(botById('pip')))).toBe(true);
    expect(isBotName('Stockfish (level 5)')).toBe(true);
    expect(isBotName('Harrsh')).toBe(false);
  });

  it('prefers the better candidate when it does not blunder', () => {
    const rufus = botById('rufus');
    let rolls = [0.99, 0.5];
    expect(chooseMove(rufus, start(), lines, 'e2e4', null, () => rolls.shift()!)).toBe('e2e4');
    // For Black the same White-side scores rank the other way round.
    const black = createPosition('standard', 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    rolls = [0.99, 0.5];
    expect(chooseMove(rufus, black, [{ score: { cp: 900 }, pv: ['a7a6'] }, { score: { cp: 0 }, pv: ['e7e5'] }], 'e7e5', null, () => rolls.shift()!)).toBe('e7e5');
  });

  it('blunders with a legal move', () => {
    const pos = start();
    for (let i = 0; i < 20; i++) {
      const rolls = [0, i / 20];
      expect(legalMove(pos, chooseMove(botById('pip'), pos, lines, 'e2e4', null, () => rolls.shift()!))).toBeTruthy();
    }
  });
});
