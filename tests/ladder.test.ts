import { makeSan, parseSan } from 'chessops/san';
import { describe, expect, it } from 'vitest';
import { botById, BOTS, botPgnName, chooseMove } from '../shared/bots';
import { botLadder } from '../shared/ladder';
import { bookMove, PERSONALITIES, styleBonus } from '../shared/personality';
import { parseClientMessage } from '../shared/protocol';
import type { GameSummary } from '../shared/records';
import { createPosition, initialFen } from '../shared/variants';

const start = () => createPosition('standard', initialFen('standard'));
const game = (date: number, bot: string, result: GameSummary['result'], extra: Partial<GameSummary> = {}): GameSummary => ({
  id: String(date), date, white: 'Ann', black: botPgnName(botById(bot)), result, reason: null, variant: 'standard', source: 'computer', rated: true, plies: 20, ...extra,
});

describe('the bot ladder', () => {
  it('rises with wins, falls with losses and crowns the bots beaten', () => {
    const ladder = botLadder([game(1, 'felix', '1-0'), game(2, 'nadia', '0-1'), game(3, 'pip', '0-1', { white: botPgnName(botById('pip')), black: 'Ann' })], 'Ann');
    expect(ladder.history.map(h => Math.sign(h.delta))).toEqual([1, -1, 1]);
    expect(ladder).toMatchObject({ wins: 2, losses: 1, draws: 0 });
    expect([...ladder.beaten].sort()).toEqual(['felix', 'pip']);
  });

  it('ignores assisted games and other people', () => {
    const ladder = botLadder([game(1, 'felix', '1-0', { rated: false }), game(2, 'felix', '1-0', { white: 'Bob' })], 'Ann', 1200);
    expect(ladder).toMatchObject({ rating: 1200, history: [], wins: 0 });
  });
});

describe('bot personalities', () => {
  it('has one for every bot but full Stockfish, with only legal book lines', () => {
    expect(Object.keys(PERSONALITIES).sort()).toEqual(BOTS.map(b => b.id).filter(id => id !== 'stockfish').sort());
    for (const [id, personality] of Object.entries(PERSONALITIES)) {
      for (const line of [...personality.white, ...personality.black]) {
        const pos = start();
        for (const san of line.split(' ')) {
          const move = parseSan(pos, san);
          expect(move, `${id}: ${line}`).toBeTruthy();
          expect(makeSan(pos, move!).replace(/[+#]/g, ''), `${id}: ${line}`).toBe(san);
          pos.play(move!);
        }
      }
    }
  });

  it('follows its opening, then stops when the game leaves it', () => {
    const pos = start();
    for (const san of ['e4', 'e5']) pos.play(parseSan(pos, san)!);
    expect(bookMove('felix', pos, ['e4', 'e5'], () => 0)).toBe('f2f4');
    expect(bookMove('felix', pos, ['e4', 'c5'], () => 0)).toBeNull();
  });

  it('lets style decide only between near-equal moves for a strong bot', () => {
    const pos = createPosition('standard', 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2');
    const rufusStyle = botById('ingrid');
    const lines = [{ score: { cp: 40 }, pv: ['a2a3'] }, { score: { cp: 30 }, pv: ['d2d4'] }, { score: { cp: -300 }, pv: ['d1h5'] }];
    expect(chooseMove(rufusStyle, pos, lines, 'a2a3', null)).toBe('d2d4');
    expect(styleBonus('trader', pos, parseSan(pos, 'exd5')!)).toBeGreaterThan(styleBonus('trader', pos, parseSan(pos, 'd4')!));
  });
});

describe('titles', () => {
  it('only accepts real ones', () => {
    const join = (title: string) => parseClientMessage(JSON.stringify({ t: 'join', code: 'ABC234', name: 'Ann', title }));
    expect(join('GM')).toMatchObject({ title: 'GM' });
    expect(join('<b>')).toMatchObject({ title: undefined });
  });
});
