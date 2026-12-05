import { describe, expect, it } from 'vitest';
import { chess960BackRank, chess960Fen, createPosition, initialFen, VARIANT_IDS } from '../shared/variants';
import { engineUci, Game, legalMove } from '../shared/game';

const play = (g: Game, moves: string) => {
  for (const m of moves.split(' ')) expect(g.play(m), `move ${m}`).not.toBeNull();
  return g;
};
const std = (fen?: string) => new Game('standard', fen ?? initialFen('standard'));

describe('move validation', () => {
  it('rejects illegal and malformed moves', () => {
    const g = std();
    for (const bad of ['e2e5', 'e7e5', 'zzzz', 'e2e2', 'e1g1', 'P@e4']) expect(g.play(bad)).toBeNull();
    expect(g.moves).toHaveLength(0);
  });
  it('handles castling in both notations', () => {
    for (const input of ['e1g1', 'e1h1', 'O-O']) {
      const g = std('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
      expect(g.play(input)?.san).toBe('O-O');
    }
    const g = std('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(engineUci(g.pos, legalMove(g.pos, 'e1h1')!, false)).toBe('e1g1');
    expect(engineUci(g.pos, legalMove(g.pos, 'e1h1')!, true)).toBe('e1h1');
  });
  it('handles en passant', () => {
    const g = play(std(), 'e4 a6 e5 d5');
    expect(g.play('e5d6')?.san).toBe('exd6');
    expect(g.pos.board.get(35)).toBeUndefined(); // d5 pawn is gone
  });
  it('requires a promotion piece', () => {
    const g = std('8/P6k/8/8/8/8/7K/8 w - - 0 1');
    expect(g.play('a7a8')).toBeNull();
    expect(g.play('a7a8n')?.san).toBe('a8=N');
  });
});

describe('end conditions', () => {
  it('checkmate', () => {
    expect(play(std(), 'f3 e5 g4 Qh4').autoResult()).toEqual({ winner: 'black', reason: 'checkmate' });
  });
  it('stalemate', () => {
    expect(play(std('7k/8/4Q3/8/8/8/8/K7 w - - 0 1'), 'Qf7').autoResult()).toEqual({ winner: null, reason: 'stalemate' });
  });
  it('insufficient material', () => {
    expect(play(std('7k/8/8/8/8/8/1r6/K7 w - - 0 1'), 'Kxb2').autoResult()?.reason).toBe('insufficient');
  });
  it('threefold is claimable, fivefold automatic', () => {
    const g = std();
    const cycle = 'Nf3 Nf6 Ng1 Ng8';
    play(g, cycle);
    expect(g.claimable()).toBeNull();
    play(g, cycle);
    expect(g.claimable()).toBe('threefold');
    expect(g.autoResult()).toBeNull();
    play(g, `${cycle} ${cycle}`);
    expect(g.autoResult()).toEqual({ winner: null, reason: 'fivefold' });
  });
  it('50-move rule is claimable, 75-move automatic', () => {
    const g = std('7k/8/8/8/8/8/R7/K7 w - - 99 80');
    play(g, 'Rb2');
    expect(g.claimable()).toBe('fifty');
    expect(g.autoResult()).toBeNull();
    expect(play(std('7k/8/8/8/8/8/R7/K7 w - - 149 100'), 'Rb2').autoResult()?.reason).toBe('seventyfive');
  });
  it('checkmate beats the 75-move rule', () => {
    expect(play(std('7k/8/6K1/8/8/8/8/R7 w - - 149 100'), 'Ra8').autoResult()?.reason).toBe('checkmate');
  });
  it('flag fall against insufficient material is a draw', () => {
    expect(std('7k/8/8/8/8/8/R7/K7 w - - 0 1').flagResult('white')).toEqual({ winner: null, reason: 'timeout-insufficient' });
    expect(std('7k/8/8/8/8/8/R7/K7 w - - 0 1').flagResult('black')).toEqual({ winner: 'white', reason: 'timeout' });
  });
  it('undo restores position and repetition history', () => {
    const g = play(std(), 'e4 e5 Nf3');
    g.undo(2);
    expect(g.moves.map(m => m.san)).toEqual(['e4']);
    expect(g.turn).toBe('black');
  });
});

describe('variants', () => {
  it('every variant has a playable start', () => {
    for (const v of VARIANT_IDS) {
      const g = new Game(v, initialFen(v, 100));
      expect(g.pos.hasDests(), v).toBe(true);
      expect(g.autoResult(), v).toBeNull();
    }
  });
  it('all 960 Chess960 positions are legal and distinct', () => {
    const all = new Set<string>();
    for (let n = 0; n < 960; n++) {
      all.add(chess960BackRank(n));
      createPosition('chess960', chess960Fen(n));
    }
    expect(all.size).toBe(960);
    expect(chess960BackRank(518)).toBe('rnbqkbnr');
  });
  it('king of the hill', () => {
    const g = new Game('kingofthehill', '7k/8/8/8/8/3K4/8/6R1 w - - 0 1');
    play(g, 'Kd4');
    expect(g.autoResult()).toEqual({ winner: 'white', reason: 'variant' });
  });
  it('three-check', () => {
    const g = new Game('threecheck', '7k/8/8/8/8/8/8/KR6 w - - 1+3 0 1');
    play(g, 'Rb8');
    expect(g.autoResult()).toEqual({ winner: 'white', reason: 'variant' });
  });
  it('antichess forces captures and rewards losing everything', () => {
    const g = new Game('antichess', '8/8/8/8/8/1p6/P7/8 w - - 0 1');
    expect(g.play('a2a3')).toBeNull();
    play(g, 'axb3');
    expect(g.autoResult()).toEqual({ winner: 'black', reason: 'variant' });
  });
  it('atomic explosion wins', () => {
    const g = new Game('atomic', '3qk3/3p4/8/8/8/8/8/3QK3 w - - 0 1');
    play(g, 'Qxd7');
    expect(g.autoResult()?.winner).toBe('white');
  });
  it('crazyhouse drops', () => {
    const g = new Game('crazyhouse', initialFen('crazyhouse'));
    play(g, 'e4 d5 exd5 Qxd5');
    expect(g.play('P@e4')).not.toBeNull();
  });
  it('racing kings', () => {
    const g = new Game('racingkings', '8/K7/8/8/8/8/7k/8 w - - 0 1');
    play(g, 'Kb8');
    expect(g.autoResult()?.winner).toBe('white');
  });
});
