import type { Position } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import type { Rules } from 'chessops/types';
import { defaultPosition, setupPosition } from 'chessops/variant';

export const VARIANTS = {
  standard: { name: 'Standard', rules: 'chess', pgn: undefined },
  chess960: { name: 'Chess960', rules: 'chess', pgn: 'Chess960' },
  kingofthehill: { name: 'King of the Hill', rules: 'kingofthehill', pgn: 'King of the Hill' },
  threecheck: { name: 'Three-check', rules: '3check', pgn: 'Three-check' },
  antichess: { name: 'Antichess', rules: 'antichess', pgn: 'Antichess' },
  atomic: { name: 'Atomic', rules: 'atomic', pgn: 'Atomic' },
  horde: { name: 'Horde', rules: 'horde', pgn: 'Horde' },
  racingkings: { name: 'Racing Kings', rules: 'racingkings', pgn: 'Racing Kings' },
  crazyhouse: { name: 'Crazyhouse', rules: 'crazyhouse', pgn: 'Crazyhouse' },
} as const satisfies Record<string, { name: string; rules: Rules; pgn: string | undefined }>;

export type VariantId = keyof typeof VARIANTS;
export const VARIANT_IDS = Object.keys(VARIANTS) as VariantId[];

/** The engine only understands normal chess and Chess960. */
export const supportsEngine = (v: VariantId) => v === 'standard' || v === 'chess960';

/** Back rank for a Chess960 position number (0-959), using Scharnagl numbering. 518 is the normal setup. */
export function chess960BackRank(n: number): string {
  const rank: string[] = Array(8).fill('');
  const emptyFiles = () => rank.map((p, i) => (p ? -1 : i)).filter(i => i >= 0);
  let rest = n;
  rank[(rest % 4) * 2 + 1] = 'b'; // light-squared bishop
  rest = Math.floor(rest / 4);
  rank[(rest % 4) * 2] = 'b'; // dark-squared bishop
  rest = Math.floor(rest / 4);
  rank[emptyFiles()[rest % 6]!] = 'q';
  rest = Math.floor(rest / 6);
  const knights = [[0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]][rest]!;
  const free = emptyFiles();
  for (const k of knights) rank[free[k]!] = 'n';
  const last = emptyFiles();
  rank[last[0]!] = 'r';
  rank[last[1]!] = 'k';
  rank[last[2]!] = 'r';
  return rank.join('');
}

export function chess960Fen(n: number): string {
  const back = chess960BackRank(n);
  return `${back}/pppppppp/8/8/8/8/PPPPPPPP/${back.toUpperCase()} w KQkq - 0 1`;
}

export function initialFen(variant: VariantId, chess960Number?: number): string {
  if (variant === 'chess960') return chess960Fen(chess960Number ?? Math.floor(Math.random() * 960));
  return makeFen(defaultPosition(VARIANTS[variant].rules).toSetup());
}

/** Parses and legality-checks a FEN for a variant. Throws an Error with a readable message. */
export function createPosition(variant: VariantId, fen: string): Position {
  const setup = parseFen(fen);
  if (setup.isErr) throw new Error(`Invalid FEN (${setup.error.message})`);
  const pos = setupPosition(VARIANTS[variant].rules, setup.value);
  if (pos.isErr) throw new Error(`Illegal position (${pos.error.message})`);
  return pos.value;
}
