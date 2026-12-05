import { describe, expect, it } from 'vitest';
import { THRESHOLDS } from '../shared/analysisConfig';
import { classify, cpLoss, formatScore, moveAccuracy, whiteWin, winDrop, winPercent } from '../shared/eval';
import { Game } from '../shared/game';
import { gameToPgn, importPgn, mainline, readComments, treeToPgn } from '../shared/pgn';
import { initialFen, VARIANT_IDS } from '../shared/variants';

describe('PGN round trip', () => {
  it('keeps moves, comments, variations, NAGs and clocks', () => {
    const text = `[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 { [%clk 0:05:00] best by test } e5 (1... c5 $1 2. Nf3 (2. c3)) 2. Nf3 *\n`;
    const first = importPgn(text)[0]!;
    const out = treeToPgn(first.headers, first.tree, first.comments);
    const second = importPgn(out)[0]!;
    expect(mainline(second.tree).map(m => m.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(out).toContain('c5');
    expect(out).toContain('( 2. c3 )');
    expect(out).toContain('$1');
    expect(readComments(mainline(second.tree)[0]!)).toEqual({ text: 'best by test', clock: 300 });
  });
  it('round trips every variant from its start position', () => {
    for (const v of VARIANT_IDS) {
      const g = new Game(v, initialFen(v, 42));
      for (let i = 0; i < 6; i++) {
        const [from, tos] = [...g.pos.allDests()].find(([, s]) => s.nonEmpty())!;
        const to = tos.first()!;
        const files = 'abcdefgh';
        const name = (s: number) => files[s % 8]! + (Math.floor(s / 8) + 1);
        if (!g.play(name(from) + name(to), 1000 * i)) g.play(`${name(from)}${name(to)}q`);
        if (g.autoResult()) break;
      }
      const pgn = gameToPgn(v, g.initialFen, g.moves, { white: 'a', black: 'b', result: null });
      const back = importPgn(pgn)[0]!;
      expect(back.variant, pgn).toBe(v);
      expect(back.truncated, pgn).toBe(false);
      expect(mainline(back.tree).map(m => m.fen)).toEqual(g.moves.map(m => m.fen));
    }
  });
  it('reports bad input', () => {
    expect(() => importPgn('hello world')).toThrow();
    expect(importPgn('1. e4 e5 2. Ke8 *')[0]!.truncated).toBe(true);
  });
});

describe('evaluation', () => {
  it('converts centipawns to win percent', () => {
    expect(winPercent(0)).toBe(50);
    expect(winPercent(100)).toBeCloseTo(59.1, 1);
    expect(winPercent(-100)).toBeCloseTo(40.9, 1);
    expect(whiteWin({ mate: -3 })).toBe(0);
    expect(whiteWin({ mate: 2 })).toBe(100);
  });
  it('measures the drop for the mover', () => {
    expect(winDrop({ cp: 0 }, { cp: -300 }, 'white')).toBeGreaterThan(THRESHOLDS.blunder);
    expect(winDrop({ cp: 0 }, { cp: -300 }, 'black')).toBe(0);
    expect(cpLoss({ cp: 50 }, { cp: 250 }, 'black')).toBe(200);
  });
  it('classifies by threshold', () => {
    const c = (drop: number, extra = {}) => classify({ drop, isBest: false, isBook: false, isForced: false, ...extra });
    expect([c(0), c(2), c(3), c(5), c(9.9), c(10), c(15), c(60)]).toEqual(['excellent', 'excellent', 'good', 'inaccuracy', 'inaccuracy', 'mistake', 'blunder', 'blunder']);
    expect(c(30, { isBest: true })).toBe('best');
    expect(c(30, { isBook: true })).toBe('book');
    expect(c(30, { isForced: true })).toBe('forced');
  });
  it('accuracy and score text', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 0);
    expect(moveAccuracy(80)).toBeLessThan(5);
    expect(formatScore({ cp: -35 })).toBe('-0.35');
    expect(formatScore({ mate: -2 })).toBe('-M2');
  });
});
