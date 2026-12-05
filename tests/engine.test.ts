import { describe, expect, it } from 'vitest';
import { parseInfo, UciEngine, type EngineTransport } from '../client/src/engine/uci';
import { evaluate, reviewGame } from '../client/src/engine/review';
import { Game } from '../shared/game';
import { initialFen } from '../shared/variants';

const START = initialFen('standard');

/** A scripted engine: answers the handshake, and each `go` after a tick (or on `stop` when infinite). */
function fake(reply: (position: string) => string[] = () => ['info depth 1 score cp 20 nodes 10 nps 100 pv e2e4', 'bestmove e2e4']) {
  const log: string[] = [];
  let position = '';
  let waiting: string[] | null = null;
  const transport: EngineTransport = {
    onmessage: null,
    onerror: null,
    terminate: () => {},
    postMessage(command) {
      log.push(command);
      const say = (lines: string[]) => setTimeout(() => lines.forEach(data => transport.onmessage?.({ data })), 1);
      if (command === 'uci') say(['uciok']);
      else if (command === 'isready') say(['readyok']);
      else if (command.startsWith('position')) position = command;
      else if (command === 'go infinite') waiting = reply(position);
      else if (command.startsWith('go')) say(reply(position));
      else if (command === 'stop' && waiting) {
        say(waiting);
        waiting = null;
      }
    },
  };
  return { transport, log };
}

describe('UCI wrapper', () => {
  it('parses info lines from White’s point of view', () => {
    expect(parseInfo('info depth 12 multipv 2 score cp 35 nodes 5 nps 7 pv e7e5 g1f3', true)).toMatchObject({ multipv: 2, depth: 12, score: { cp: -35 }, pv: ['e7e5', 'g1f3'] });
    expect(parseInfo('info depth 5 score mate 3 pv a1a8', false)?.score).toEqual({ mate: 3 });
    expect(parseInfo('info depth 5 score cp 3 lowerbound pv a1a8', false)).toBeNull();
    expect(parseInfo('info string hello', false)).toBeNull();
  });
  it('waits for readyok after changing options', async () => {
    const { transport, log } = fake();
    const engine = new UciEngine(transport, { Hash: 64 });
    const result = await engine.analyse({ fen: START, depth: 4, multipv: 3 });
    expect(result?.bestmove).toBe('e2e4');
    expect(log).toContain('setoption name Hash value 64');
    expect(log).toContain('setoption name MultiPV value 3');
    expect(log.indexOf('go depth 4')).toBeGreaterThan(log.lastIndexOf('isready'));
  });
  it('stops a running search and never mixes in its output', async () => {
    const { transport, log } = fake(p => (p.includes(' b ') ? ['info depth 2 score cp 5 pv e7e5', 'bestmove e7e5'] : ['info depth 9 score cp 99 pv d2d4', 'bestmove d2d4']));
    const engine = new UciEngine(transport);
    const seen: string[] = [];
    const first = engine.analyse({ fen: START, infinite: true }, lines => seen.push(lines[0]!.pv[0]!));
    while (!log.includes('go infinite')) await new Promise(r => setTimeout(r, 5));
    const second = engine.analyse({ fen: START.replace(' w ', ' b '), depth: 2 });
    const [a, b] = await Promise.all([first, second]);
    expect(seen).toEqual([]);
    expect(a?.bestmove).toBe('d2d4');
    expect(b?.bestmove).toBe('e7e5');
    expect(b?.lines.map(l => l.pv[0])).toEqual(['e7e5']);
    expect(log.indexOf('stop')).toBeLessThan(log.findIndex(c => c.includes(' b ')));
  });
  it('drops searches that were superseded before they started', async () => {
    const { transport, log } = fake();
    const engine = new UciEngine(transport);
    const a = engine.analyse({ fen: START, depth: 1 });
    const b = engine.analyse({ fen: START, depth: 2 });
    expect(await a).toBeNull();
    expect(await b).not.toBeNull();
    expect(log).not.toContain('go depth 1');
  });
});

describe('game review', () => {
  it('classifies a blunder and marks mate positions', async () => {
    // White POV: level until Black allows mate with 2...Nf6?? in a scholar's mate line.
    const { transport } = fake(p => {
      const black = p.includes(' b ');
      const mating = p.includes('r1bqkb1r/pppp1ppp/2n2n2/4p2Q');
      return mating ? ['info depth 1 score mate 1 pv h5f7', 'bestmove h5f7'] : [`info depth 1 score cp ${black ? -30 : 30} pv ${black ? 'g7g6' : 'a2a3'}`, `bestmove ${black ? 'g7g6' : 'a2a3'}`];
    });
    const review = await reviewGame(new UciEngine(transport), 'standard', START, ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'], {
      limits: { depth: 1 }, isBook: () => false, onProgress: () => {}, cancelled: () => false,
    });
    expect(review!.scores).toHaveLength(8);
    expect(review!.moves[5]!.kind).toBe('blunder');
    expect(review!.moves[6]!.kind).toBe('best');
    expect(review!.scores[7]).toEqual({ mate: 0, cp: 1 });
    expect(review!.sides.black.accuracy).toBeLessThan(review!.sides.white.accuracy);
    expect(review!.sides.black.acpl).toBeGreaterThan(100);
  });
  it('evaluates a stalemate without asking the engine', async () => {
    const { transport, log } = fake();
    const game = new Game('standard', '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    const result = await evaluate(new UciEngine(transport), game, { depth: 3 });
    expect(result?.score).toEqual({ cp: 0 });
    expect(log.some(c => c.startsWith('go'))).toBe(false);
  });
});
