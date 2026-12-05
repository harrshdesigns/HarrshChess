import type { Color } from 'chessops/types';
import { makeUci } from 'chessops/util';
import type { MoveClass } from '../../../shared/analysisConfig';
import { classify, cpLoss, gameAccuracy, moveAccuracy, winDrop, type Score } from '../../../shared/eval';
import { Game, legalMove } from '../../../shared/game';
import type { VariantId } from '../../../shared/variants';
import type { UciEngine } from './uci';

export interface Evaluation {
  score: Score;
  /** Best move in chessops UCI (castling as king takes rook), null at the end of a game. */
  best: string | null;
  depth: number;
}

export interface ReviewedMove {
  uci: string;
  san: string;
  color: Color;
  /** Position before the move. */
  fenBefore: string;
  best: string | null;
  before: Score;
  after: Score;
  drop: number;
  loss: number;
  kind: MoveClass;
}

export interface SideSummary {
  accuracy: number;
  acpl: number;
  counts: Partial<Record<MoveClass, number>>;
}

export interface Review {
  moves: ReviewedMove[];
  /** One per position, so one more than the number of moves. */
  scores: Score[];
  sides: Record<Color, SideSummary>;
}

export interface Limits {
  depth?: number;
  movetime?: number;
}

const cache = new Map<string, Evaluation>();

export function legalMoveCount(game: Game): number {
  let count = 0;
  for (const [from, squares] of game.pos.allDests()) {
    // A promotion is one destination but several moves.
    for (const to of squares) count += game.pos.board.pawn.has(from) && (to < 8 || to >= 56) ? 4 : 1;
  }
  return count;
}

/** Evaluates the game's current position (cached by FEN and search limit). */
export async function evaluate(engine: UciEngine, game: Game, limits: Limits): Promise<Evaluation | null> {
  const result = game.autoResult();
  if (result && (result.reason === 'checkmate' || result.reason === 'stalemate' || result.reason === 'insufficient')) {
    const score: Score = result.winner ? { mate: 0, cp: result.winner === 'white' ? 1 : -1 } : { cp: 0 };
    return { score, best: null, depth: 0 };
  }
  const chess960 = game.variant === 'chess960';
  const key = `${game.fen}|${limits.depth ?? ''}|${limits.movetime ?? ''}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const found = await engine.analyse({ fen: game.fen, ...limits, chess960 });
  const line = found?.lines[0];
  if (!found || !line) return null;
  const best = found.bestmove ? legalMove(game.pos, found.bestmove) : undefined;
  const evaluation = { score: line.score, best: best ? makeUci(best) : null, depth: line.depth };
  cache.set(key, evaluation);
  if (cache.size > 20_000) cache.delete(cache.keys().next().value!);
  return evaluation;
}

export interface ReviewOptions {
  limits: Limits;
  /** True if the position (EPD) is in the opening book. */
  isBook: (fen: string) => boolean;
  onProgress: (done: number, total: number) => void;
  cancelled: () => boolean;
}

/** Evaluates every position of a game and classifies every move. Returns null if cancelled. */
export async function reviewGame(
  engine: UciEngine,
  variant: VariantId,
  initialFen: string,
  ucis: string[],
  options: ReviewOptions,
): Promise<Review | null> {
  const game = new Game(variant, initialFen);
  const evaluations: Evaluation[] = [];
  const meta: { fenBefore: string; color: Color; san: string; uci: string; forced: boolean; book: boolean }[] = [];
  let inBook = true;
  for (let i = 0; i <= ucis.length; i++) {
    const evaluation = await evaluate(engine, game, options.limits);
    if (!evaluation || options.cancelled()) return null;
    evaluations.push(evaluation);
    options.onProgress(i + 1, ucis.length + 1);
    if (i === ucis.length) break;
    const fenBefore = game.fen;
    const color = game.turn;
    const forced = legalMoveCount(game) === 1;
    const record = game.play(ucis[i]!);
    if (!record) throw new Error(`Illegal move in the game: ${ucis[i]}`);
    inBook = inBook && options.isBook(record.fen);
    meta.push({ fenBefore, color, san: record.san, uci: record.uci, forced, book: inBook });
  }
  const moves: ReviewedMove[] = meta.map((m, i) => {
    const before = evaluations[i]!;
    const after = evaluations[i + 1]!;
    const isBest = m.uci === before.best;
    const drop = isBest ? 0 : winDrop(before.score, after.score, m.color);
    return {
      uci: m.uci, san: m.san, color: m.color, fenBefore: m.fenBefore, best: before.best,
      before: before.score, after: after.score, drop,
      loss: isBest ? 0 : cpLoss(before.score, after.score, m.color),
      kind: classify({ drop, isBest, isBook: m.book, isForced: m.forced }),
    };
  });
  const side = (color: Color): SideSummary => {
    const own = moves.filter(m => m.color === color);
    const counts: SideSummary['counts'] = {};
    for (const m of own) counts[m.kind] = (counts[m.kind] ?? 0) + 1;
    const judged = own.filter(m => m.kind !== 'book' && m.kind !== 'forced');
    return {
      accuracy: gameAccuracy(judged.map(m => moveAccuracy(m.drop))),
      acpl: judged.length ? Math.round(judged.reduce((sum, m) => sum + m.loss, 0) / judged.length) : 0,
      counts,
    };
  };
  return { moves, scores: evaluations.map(e => e.score), sides: { white: side('white'), black: side('black') } };
}
