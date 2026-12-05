import { describe, expect, it } from 'vitest';
import { importPgn } from '../shared/pgn';
import { computeStats, fensOf, openingFamily, playerNames, winRate } from '../shared/stats';
import { summarise } from '../shared/summary';

const game = (white: string, black: string, result: string, id: string) => ({
  id, ...summarise(importPgn(`[White "${white}"]\n[Black "${black}"]\n\n1. e4 e5 ${result}`)[0]!, 'lan', false),
});

describe('personal stats', () => {
  const games = [game('Ann', 'Bob', '1-0', '1'), game('Bob', 'Ann', '1-0', '2'), game('Ann', 'Bob', '1/2-1/2', '3'), game('Ann', 'Bob', '*', '4')];

  it('counts from the chosen player by colour, variant and opening', () => {
    const stats = computeStats(games, 'Ann', () => 'Open Game');
    expect(stats.total).toMatchObject({ games: 3, wins: 1, draws: 1, losses: 1 });
    expect(stats.colours.map(c => c.games)).toEqual([2, 1]);
    expect(stats.variants).toMatchObject([{ label: 'Standard', games: 3 }]);
    expect(stats.openings).toMatchObject([{ label: 'Open Game', games: 3 }]);
    expect(winRate(stats.colours[0]!)).toBe(75);
  });
  it('lists players and reads positions', () => {
    expect(playerNames(games)).toEqual(['Ann', 'Bob']);
    expect(fensOf(games[0]!)).toHaveLength(3);
    expect(openingFamily('B01 · Scandinavian Defense: Modern')).toBe('Scandinavian Defense');
  });
});
