import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Game } from '../shared/game';
import { buildGraph, linesOf, nextBookMoves, type Book } from '../shared/practice';
import { initialFen } from '../shared/variants';

const book = JSON.parse(readFileSync('client/public/data/openings.json', 'utf8')) as Book;
const graph = buildGraph(book);

const drill = (name: string, variations: boolean, moves: string[]) => {
  const lines = linesOf(graph, name, variations);
  const game = new Game('standard', initialFen('standard'));
  for (const san of moves) {
    expect(nextBookMoves(graph, lines, game.fen, book).map(m => m.san)).toContain(san);
    game.play(san);
  }
  return nextBookMoves(graph, lines, game.fen, book).map(m => m.san);
};

describe('opening lines', () => {
  it('reaches nearly every named opening', () => {
    const names = new Set(Object.values(book).filter(Boolean).map(v => (v as string).split('|')[1]));
    expect(graph.openings.length).toBe(names.size);
  });
  it('follows a line to its end', () => {
    expect(drill('Italian Game', false, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])).toEqual([]);
  });
  it('offers continuations when variations are included', () => {
    expect(drill('Italian Game', true, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])).toEqual(expect.arrayContaining(['Bc5', 'Nf6']));
  });
  it('prefers the usual move order', () => {
    const game = new Game('standard', initialFen('standard'));
    game.play('e4');
    expect(nextBookMoves(graph, linesOf(graph, 'Italian Game', false), game.fen, book)[0]!.san).toBe('e5');
  });
  it('only allows moves that lead to the chosen opening', () => {
    expect(nextBookMoves(graph, linesOf(graph, 'Sicilian Defense', false), initialFen('standard'), book).map(m => m.san)).toEqual(['e4']);
  });
});
