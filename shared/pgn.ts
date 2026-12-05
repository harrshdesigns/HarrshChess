import type { Position } from 'chessops/chess';
import { INITIAL_FEN } from 'chessops/fen';
import {
  ChildNode, defaultGame, makeComment, makePgn, Node, parseComment, parsePgn, parseVariant, startingPosition,
  transform, type PgnNodeData,
} from 'chessops/pgn';
import { makeSanAndPlay, parseSan } from 'chessops/san';
import { makeUci } from 'chessops/util';
import { pgnTimeControl, type TimeControl } from './clock';
import { fenOf, legalMove, resultTag, type GameResult, type MoveRecord } from './game';
import { VARIANTS, type VariantId } from './variants';

export interface MoveData extends PgnNodeData {
  uci: string;
  /** Position after the move. */
  fen: string;
}

export type Tree = Node<MoveData>;
export type TreeNode = ChildNode<MoveData>;

export interface ParsedGame {
  headers: Map<string, string>;
  comments: string[];
  variant: VariantId;
  initialFen: string;
  tree: Tree;
  /** Set when part of the PGN contained moves that are not legal. */
  truncated: boolean;
}

export function variantOfHeaders(headers: Map<string, string>): VariantId | null {
  const tag = headers.get('Variant');
  const rules = parseVariant(tag);
  if (!rules) return null;
  if (rules === 'chess') return /960|fischer/i.test(tag ?? '') ? 'chess960' : 'standard';
  return (Object.keys(VARIANTS) as VariantId[]).find(v => VARIANTS[v].rules === rules) ?? null;
}

function toTree(raw: Node<PgnNodeData>, start: Position): { tree: Tree; truncated: boolean } {
  let truncated = false;
  const tree = transform<PgnNodeData, MoveData, Position>(raw, start.clone(), (pos, data) => {
    const move = parseSan(pos, data.san);
    if (!move) {
      truncated = true;
      return undefined;
    }
    const uci = makeUci(move);
    const san = makeSanAndPlay(pos, move);
    return { ...data, san, uci, fen: fenOf(pos) };
  });
  return { tree, truncated };
}

/** Parses PGN text that may hold several games. Throws if nothing usable is found. */
export function importPgn(text: string): ParsedGame[] {
  const games: ParsedGame[] = [];
  let error = 'No games found in this PGN';
  for (const game of parsePgn(text)) {
    const variant = variantOfHeaders(game.headers);
    if (!variant) {
      error = `Unsupported variant: ${game.headers.get('Variant')}`;
      continue;
    }
    const start = startingPosition(game.headers);
    if (start.isErr) {
      error = `Bad starting position: ${start.error.message}`;
      continue;
    }
    const { tree, truncated } = toTree(game.moves, start.value);
    if (!tree.children.length && !game.headers.get('FEN')) {
      if (truncated) error = 'The first move is not legal';
      continue;
    }
    games.push({
      headers: game.headers,
      comments: game.comments ?? [],
      variant,
      initialFen: fenOf(start.value),
      tree,
      truncated,
    });
  }
  if (!games.length) throw new Error(error);
  return games;
}

export function makeHeaders(variant: VariantId, initialFen: string, extra: Record<string, string> = {}): Map<string, string> {
  const headers = new Map<string, string>([
    ['Event', 'LAN Chess'], ['Site', 'LAN'], ['Date', pgnDate(new Date())], ['Round', '-'],
    ['White', '?'], ['Black', '?'], ['Result', '*'],
  ]);
  for (const [k, v] of Object.entries(extra)) headers.set(k, v);
  const tag = VARIANTS[variant].pgn;
  if (tag) headers.set('Variant', tag);
  if (variant === 'chess960' || (variant === 'standard' && initialFen !== INITIAL_FEN)) {
    headers.set('SetUp', '1');
    headers.set('FEN', initialFen);
  } else if (variant !== 'standard') {
    headers.set('FEN', initialFen);
    headers.set('SetUp', '1');
  }
  return headers;
}

export function pgnDate(d: Date): string {
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

export function treeToPgn(headers: Map<string, string>, tree: Tree, comments: string[] = []): string {
  const game = defaultGame<PgnNodeData>(() => new Map(headers));
  game.moves = tree;
  if (comments.length) game.comments = comments;
  return makePgn(game);
}

/** A straight line of moves as a tree. */
export function lineToTree(moves: MoveRecord[]): Tree {
  const root = new Node<MoveData>();
  let node: Node<MoveData> = root;
  for (const m of moves) {
    const data: MoveData = { san: m.san, uci: m.uci, fen: m.fen };
    if (m.clock !== undefined) data.comments = [makeComment({ clock: m.clock / 1000 })];
    const child = new ChildNode(data);
    node.children.push(child);
    node = child;
  }
  return root;
}

export interface PgnMeta {
  white: string;
  black: string;
  result: GameResult | null;
  timeControl?: TimeControl;
  event?: string;
}

export function gameToPgn(variant: VariantId, initialFen: string, moves: MoveRecord[], meta: PgnMeta): string {
  const extra: Record<string, string> = { White: meta.white, Black: meta.black, Result: resultTag(meta.result) };
  if (meta.event) extra.Event = meta.event;
  if (meta.timeControl) extra.TimeControl = pgnTimeControl(meta.timeControl);
  if (meta.result) extra.Termination = meta.result.reason;
  return treeToPgn(makeHeaders(variant, initialFen, extra), lineToTree(moves));
}

export function mainline(tree: Tree): MoveData[] {
  return [...tree.mainline()];
}

/** Adds `input` as a child of `node` (or returns the existing child). Null if illegal. */
export function addMove(node: Tree, pos: Position, input: string): TreeNode | null {
  const move = legalMove(pos, input);
  if (!move) return null;
  const uci = makeUci(move);
  const existing = node.children.find(c => c.data.uci === uci);
  if (existing) return existing;
  const after = pos.clone();
  const san = makeSanAndPlay(after, move);
  const child = new ChildNode<MoveData>({ san, uci, fen: fenOf(after) });
  node.children.push(child);
  return child;
}

export function readComments(data: PgnNodeData): { text: string; clock?: number } {
  let clock: number | undefined;
  const text = (data.comments ?? [])
    .map(c => {
      const parsed = parseComment(c);
      if (parsed.clock !== undefined) clock = parsed.clock;
      return parsed.text.trim();
    })
    .filter(Boolean)
    .join(' ');
  return { text, clock };
}
