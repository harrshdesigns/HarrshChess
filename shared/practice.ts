// Opening lines, rebuilt from the bundled opening book (which stores positions, not move lists).
import { Chess } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSanAndPlay } from 'chessops/san';
import { makeUci, squareRank } from 'chessops/util';

/** EPD of a known position -> "ECO|Name", or 0 for positions only passed through. */
export type Book = Record<string, string | 0>;

export interface BookMove {
  uci: string;
  san: string;
  epd: string;
  /** How likely a drill is to choose this: more for mainstream moves with more lines behind them. */
  weight: number;
}

export interface Opening {
  name: string;
  eco: string;
  /** Positions carrying exactly this name. */
  positions: string[];
}

export interface OpeningGraph {
  openings: Opening[];
  /** Plies from the starting position. */
  depth: Map<string, number>;
  parents: Map<string, string[]>;
  /** Roughly how much of the book lies beyond a position: a measure of how mainstream it is. */
  size: Map<string, number>;
}

const epdOfPosition = (pos: Chess) => makeFen(pos.toSetup(), { epd: true });
const positionOf = (epd: string) => Chess.fromSetup(parseFen(`${epd} 0 1`).unwrap()).unwrap();

function* bookPositions(pos: Chess, book: Book) {
  for (const [from, targets] of pos.allDests()) {
    for (const to of targets) {
      const promotes = pos.board.pawn.has(from) && (squareRank(to) === 0 || squareRank(to) === 7);
      const move = { from, to, promotion: promotes ? ('queen' as const) : undefined };
      const after = pos.clone();
      const san = makeSanAndPlay(after, move);
      const epd = epdOfPosition(after);
      if (epd in book) yield { uci: makeUci(move), san, epd, after };
    }
  }
}

/** Walks the book breadth first, so every transposition of the same length is a known way in. */
export function buildGraph(book: Book): OpeningGraph {
  const start = Chess.default();
  const depth = new Map([[epdOfPosition(start), 0]]);
  const parents = new Map<string, string[]>();
  let frontier = [start];
  for (let ply = 1; frontier.length; ply++) {
    const next: Chess[] = [];
    for (const pos of frontier) {
      const from = epdOfPosition(pos);
      for (const { epd, after } of bookPositions(pos, book)) {
        const known = depth.get(epd);
        if (known === undefined) {
          depth.set(epd, ply);
          parents.set(epd, [from]);
          next.push(after);
        } else if (known === ply) parents.get(epd)!.push(from);
      }
    }
    frontier = next;
  }
  const named = new Map<string, Opening>();
  for (const epd of depth.keys()) {
    const entry = book[epd];
    if (!entry) continue;
    const [eco, name] = entry.split('|') as [string, string];
    const opening = named.get(name) ?? { name, eco, positions: [] };
    opening.positions.push(epd);
    named.set(name, opening);
  }
  const size = new Map([...depth.keys()].map(epd => [epd, 1]));
  // Positions were found shallowest first; add each one's share to its parents, deepest first.
  for (const epd of [...depth.keys()].reverse()) {
    const from = parents.get(epd) ?? [];
    for (const parent of from) size.set(parent, size.get(parent)! + size.get(epd)! / from.length);
  }
  return { openings: [...named.values()].sort((a, b) => a.name.localeCompare(b.name)), depth, parents, size };
}

const isVariationOf = (name: string, of: string) => name.startsWith(`${of}:`) || name.startsWith(`${of},`);

/**
 * Every position on the way to the opening (and optionally to its variations), each with the number of
 * lines running through it, so a drill can favour the better known moves.
 */
export type Lines = Map<string, number>;

export function linesOf(graph: OpeningGraph, name: string, variations: boolean): Lines {
  const ply = (epd: string) => graph.depth.get(epd)!;
  const own = graph.openings.find(o => o.name === name)?.positions ?? [];
  // The shortest ways to the opening itself; longer transpositions into the same name are not drilled.
  const shortest = Math.min(...own.map(ply));
  const targets = own.filter(epd => ply(epd) === shortest);
  if (variations) targets.push(...graph.openings.filter(o => isVariationOf(o.name, name)).flatMap(o => o.positions));
  const lines: Lines = new Map(targets.map(epd => [epd, 1]));
  const queue = [...lines.keys()];
  while (queue.length) {
    for (const parent of graph.parents.get(queue.pop()!) ?? []) {
      if (!lines.has(parent)) {
        lines.set(parent, 0);
        queue.push(parent);
      }
    }
  }
  // Deepest first, so a position is complete before it is added to its parents.
  for (const epd of [...lines.keys()].sort((a, b) => ply(b) - ply(a))) {
    for (const parent of graph.parents.get(epd) ?? []) lines.set(parent, lines.get(parent)! + lines.get(epd)!);
  }
  return lines;
}

/** The moves that stay inside the chosen lines. Empty once the end of the line is reached. */
export function nextBookMoves(graph: OpeningGraph, lines: Lines, fen: string, book: Book): BookMove[] {
  const pos = positionOf(fen.split(' ').slice(0, 4).join(' '));
  const ply = graph.depth.get(epdOfPosition(pos));
  if (ply === undefined) return [];
  return [...bookPositions(pos, book)]
    .filter(m => lines.has(m.epd) && graph.depth.get(m.epd) === ply + 1)
    .map(({ after: _after, ...move }) => ({ ...move, weight: lines.get(move.epd)! * graph.size.get(move.epd)! ** 2 }))
    .sort((a, b) => b.weight - a.weight);
}

/** A random book move, the better known ones more often. `random` is in [0, 1). */
export function pickMove(moves: BookMove[], random: number): BookMove | undefined {
  let left = random * moves.reduce((sum, m) => sum + m.weight, 0);
  return moves.find(m => (left -= m.weight) < 0) ?? moves[0];
}
