import { normalizeMove, type Position } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { makeFen } from 'chessops/fen';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import { isNormal, type Color, type Move } from 'chessops/types';
import { kingCastlesTo, makeUci, opposite, parseUci, squareFile, squareRank } from 'chessops/util';
import { createPosition, type VariantId } from './variants';

export type EndReason =
  | 'checkmate' | 'stalemate' | 'insufficient' | 'fivefold' | 'seventyfive' | 'threefold' | 'fifty'
  | 'agreement' | 'resign' | 'timeout' | 'timeout-insufficient' | 'variant' | 'aborted';

export interface GameResult {
  winner: Color | null;
  reason: EndReason;
}

export interface MoveRecord {
  uci: string;
  san: string;
  /** Position after the move. */
  fen: string;
  /** Mover's remaining clock after the move, ms. */
  clock?: number;
}

export type ClaimType = 'threefold' | 'fifty';

export const REASON_TEXT: Record<EndReason, string> = {
  checkmate: 'Checkmate', stalemate: 'Stalemate', insufficient: 'Insufficient material',
  fivefold: 'Fivefold repetition', seventyfive: '75-move rule', threefold: 'Threefold repetition',
  fifty: '50-move rule', agreement: 'Draw agreed', resign: 'Resignation', timeout: 'Time out',
  'timeout-insufficient': 'Time out, but no mating material', variant: 'Variant win', aborted: 'Game aborted',
};

export function resultTag(result: GameResult | null | undefined): '1-0' | '0-1' | '1/2-1/2' | '*' {
  if (!result || result.reason === 'aborted') return '*';
  return result.winner === 'white' ? '1-0' : result.winner === 'black' ? '0-1' : '1/2-1/2';
}

export function resultText(result: GameResult): string {
  if (result.reason === 'aborted') return REASON_TEXT.aborted;
  const head = result.winner ? `${result.winner === 'white' ? 'White' : 'Black'} wins` : 'Draw';
  return `${head} · ${REASON_TEXT[result.reason]}`;
}

/** Position identity for repetition counting: FEN without the move counters. */
export function positionKey(pos: Position): string {
  return makeFen(pos.toSetup(), { epd: true });
}

export const fenOf = (pos: Position) => makeFen(pos.toSetup());

/** Accepts both e1g1 and e1h1 castling. Returns undefined unless the move is legal. */
export function legalMove(pos: Position, input: string): Move | undefined {
  const parsed = parseUci(input) ?? parseSan(pos, input);
  if (!parsed) return undefined;
  const move = normalizeMove(pos, parsed);
  return pos.isLegal(move) ? move : undefined;
}

/** UCI as a non-960 engine expects it: castling written as the king's two-square step. */
export function engineUci(pos: Position, move: Move, chess960: boolean): string {
  if (!chess960 && isNormal(move) && pos.board.king.has(move.from)) {
    const target = pos.board.get(move.to);
    if (target?.color === pos.turn && target.role === 'rook') {
      const side = squareFile(move.to) < squareFile(move.from) ? 'a' : 'h';
      return makeUci({ from: move.from, to: kingCastlesTo(pos.turn, side) });
    }
  }
  return makeUci(move);
}

export function isPromotionMove(pos: Position, from: number, to: number): boolean {
  return pos.board.pawn.has(from) && (squareRank(to) === 0 || squareRank(to) === 7);
}

/** Legal destinations in chessground's format. */
export function destsOf(pos: Position, variant: VariantId) {
  return chessgroundDests(pos, { chess960: variant === 'chess960' });
}

export function endOfPosition(pos: Position, repetitions: number): GameResult | null {
  if (pos.isVariantEnd()) return { winner: pos.variantOutcome()?.winner ?? null, reason: 'variant' };
  const ctx = pos.ctx();
  if (pos.isCheckmate(ctx)) return { winner: opposite(pos.turn), reason: 'checkmate' };
  // Antichess turns "no legal moves" into a win through variantOutcome.
  const variantWin = pos.variantOutcome(ctx);
  if (variantWin) return { winner: variantWin.winner ?? null, reason: 'variant' };
  if (pos.isStalemate(ctx)) return { winner: null, reason: 'stalemate' };
  if (pos.isInsufficientMaterial()) return { winner: null, reason: 'insufficient' };
  if (repetitions >= 5) return { winner: null, reason: 'fivefold' };
  if (pos.rules !== 'crazyhouse' && pos.halfmoves >= 150) return { winner: null, reason: 'seventyfive' };
  return null;
}

/** A game as a list of moves from a starting position. Used by the server and by every local mode. */
export class Game {
  pos: Position;
  moves: MoveRecord[] = [];
  private keys: string[];

  constructor(readonly variant: VariantId, readonly initialFen: string) {
    this.pos = createPosition(variant, initialFen);
    this.keys = [positionKey(this.pos)];
  }

  static replay(variant: VariantId, initialFen: string, moves: { uci: string; clock?: number }[]): Game {
    const game = new Game(variant, initialFen);
    for (const m of moves) {
      if (!game.play(m.uci, m.clock)) throw new Error(`Illegal move in saved game: ${m.uci}`);
    }
    return game;
  }

  get turn(): Color {
    return this.pos.turn;
  }

  get fen(): string {
    return fenOf(this.pos);
  }

  /** Plays a UCI or SAN move. Returns null if it is illegal. */
  play(input: string, clock?: number): MoveRecord | null {
    const move = legalMove(this.pos, input);
    if (!move) return null;
    const uci = makeUci(move);
    const san = makeSanAndPlay(this.pos, move);
    const record: MoveRecord = { uci, san, fen: this.fen };
    if (clock !== undefined) record.clock = clock;
    this.moves.push(record);
    this.keys.push(positionKey(this.pos));
    return record;
  }

  undo(count = 1): void {
    const keep = this.moves.slice(0, Math.max(0, this.moves.length - count));
    this.pos = createPosition(this.variant, this.initialFen);
    this.moves = [];
    this.keys = [positionKey(this.pos)];
    for (const m of keep) this.play(m.uci, m.clock);
  }

  repetitions(): number {
    const current = this.keys[this.keys.length - 1];
    return this.keys.filter(k => k === current).length;
  }

  /** A draw the player may claim right now. */
  claimable(): ClaimType | null {
    if (this.repetitions() >= 3) return 'threefold';
    if (this.pos.rules !== 'crazyhouse' && this.pos.halfmoves >= 100) return 'fifty';
    return null;
  }

  /** A result forced by the position alone (mate, stalemate, automatic draws, variant wins). */
  autoResult(): GameResult | null {
    return endOfPosition(this.pos, this.repetitions());
  }

  /** `loser` ran out of time. It is a draw if the opponent could never win. */
  flagResult(loser: Color): GameResult {
    const winner = opposite(loser);
    if (this.pos.hasInsufficientMaterial(winner)) return { winner: null, reason: 'timeout-insufficient' };
    return { winner, reason: 'timeout' };
  }
}
