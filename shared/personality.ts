// What makes one bot play unlike another: the openings it likes and the kind of move it leans towards.
import type { Position } from 'chessops/chess';
import { makeSan, parseSan } from 'chessops/san';
import { isNormal, type Move } from 'chessops/types';
import { makeUci, opposite, squareFile, squareRank } from 'chessops/util';

export const STYLES = {
  attacking: { label: 'Attacker', about: 'goes for your king' },
  defensive: { label: 'Defender', about: 'keeps everything covered' },
  positional: { label: 'Strategist', about: 'builds up in the centre' },
  trader: { label: 'Trader', about: 'swaps pieces whenever it can' },
  storm: { label: 'Pawn stormer', about: 'throws pawns forward' },
} as const;

export type Style = keyof typeof STYLES;

export interface Personality {
  style: Style;
  /** The openings named in the bot picker. */
  likes: string;
  /** Lines from the first move, in SAN: the ones it follows as White and as Black. */
  white: string[];
  black: string[];
}

const p = (style: Style, likes: string, white: string[], black: string[]): Personality => ({ style, likes, white, black });

export const PERSONALITIES: Record<string, Personality> = {
  pip: p('attacking', 'early queen adventures', ['e4 e5 Qh5', 'e4 c5 Qh5', 'e4 e6 Qh5'], ['e4 e5 Nc3 Qf6', 'd4 e5']),
  bramble: p('defensive', 'quiet pawn moves', ['d3 d5 Nd2', 'e3 e5 Be2'], ['e4 d6 d4 e6', 'd4 d6 c4 e6']),
  mochi: p('trader', 'the Exchange French', ['e4 e6 d4 d5 exd5', 'e4 d5 exd5'], ['e4 d5 exd5 Qxd5', 'd4 d5 c4 dxc4']),
  otto: p('attacking', 'the Italian Game', ['e4 e5 Nf3 Nc6 Bc4 Bc5 c3', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5'], ['e4 e5 Nf3 Nc6 Bc4 Nf6', 'd4 d5 c4 c6']),
  juno: p('positional', 'the London System', ['d4 d5 Bf4 Nf6 e3 e6 Nf3', 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3'], ['e4 c6 d4 d5', 'd4 d5 Bf4 Nf6']),
  felix: p('attacking', "the King's Gambit", ['e4 e5 f4 exf4 Nf3 g5 h4', 'e4 e5 f4 d5 exd5', 'e4 e5 f4 Bc5 Nf3'], ['e4 e5 Nf3 f5', 'd4 e5 dxe5 Nc6']),
  nadia: p('defensive', 'the Caro-Kann', ['Nf3 d5 g3 Nf6 Bg2 e6 O-O', 'Nf3 Nf6 g3 g6 Bg2'], ['e4 c6 d4 d5 e5 Bf5', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', 'd4 d5 c4 c6']),
  rufus: p('trader', 'the Exchange Ruy Lopez', ['e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O'], ['e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4', 'd4 d5 c4 e6 Nc3 Nf6']),
  ingrid: p('positional', "the Queen's Gambit", ['d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O', 'd4 d5 c4 c6 Nf3 Nf6 Nc3', 'd4 Nf6 c4 e6 Nc3'], ['e4 e6 d4 d5 Nc3 Nf6', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7']),
  kofi: p('positional', 'the English Opening', ['c4 e5 Nc3 Nf6 Nf3 Nc6 g3', 'c4 Nf6 Nc3 g6 g3 Bg7 Bg2', 'c4 c5 Nf3 Nc6 Nc3'], ['e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6', 'd4 Nf6 c4 e6 Nf3 b6']),
  mira: p('attacking', 'the Sicilian Dragon', ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3', 'e4 e5 Nc3 Nf6 f4'], ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6']),
  viktor: p('defensive', 'the Berlin Wall', ['d4 Nf6 Nf3 e6 g3 d5 Bg2 Be7 O-O', 'd4 d5 Nf3 Nf6 g3'], ['e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6', 'd4 d5 c4 e6 Nf3 Nf6 g3 Be7']),
  selene: p('positional', 'the Catalan', ['d4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O', 'd4 d5 c4 e6 Nf3 Nf6 g3'], ['e4 e6 d4 d5 e5 c5 c3 Nc6', 'd4 Nf6 c4 e6 Nc3 Bb4']),
  atlas: p('storm', "the King's Indian", ['d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4', 'e4 c6 d4 d5 e5 Bf5 g4'], ['d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5', 'e4 e5 Nf3 Nc6 Bb5 f5']),
  orion: p('attacking', 'the Najdorf', ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Bg5', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4'], ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', 'd4 Nf6 c4 g6 Nc3 d5']),
};

/** The bot's next book move, if the game so far (SAN) is still inside one of its lines. */
export function bookMove(id: string, pos: Position, played: string[], random: () => number = Math.random): string | null {
  const personality = PERSONALITIES[id];
  if (!personality) return null;
  const ply = played.length;
  const options = personality[pos.turn]
    .map(line => line.split(' '))
    .filter(line => line.length > ply && played.every((san, i) => line[i] === san.replace(/[+#]/g, '')))
    .map(line => line[ply]!);
  const san = options[Math.floor(random() * options.length)];
  const move = san ? parseSan(pos, san) : undefined;
  return move ? makeUci(move) : null;
}

const distance = (a: number, b: number) => Math.max(Math.abs(squareFile(a) - squareFile(b)), Math.abs(squareRank(a) - squareRank(b)));
const inCentre = (square: number) => squareFile(square) >= 2 && squareFile(square) <= 5 && squareRank(square) >= 2 && squareRank(square) <= 5;

/** How much a style likes a move, in centipawns. Small, so taste never outweighs a lost piece. */
export function styleBonus(style: Style, pos: Position, move: Move): number {
  if (!isNormal(move)) return 0;
  const piece = pos.board.get(move.from);
  if (!piece) return 0;
  const target = pos.board.get(move.to);
  const capture = !!target && target.color !== pos.turn;
  const castles = piece.role === 'king' && (target?.color === pos.turn || Math.abs(squareFile(move.to) - squareFile(move.from)) === 2);
  const forward = (squareRank(move.to) - squareRank(move.from)) * (pos.turn === 'white' ? 1 : -1);
  const check = makeSan(pos, move).includes('+');
  switch (style) {
    case 'attacking': {
      const king = pos.board.kingOf(opposite(pos.turn));
      const closer = king === undefined || piece.role === 'king' ? 0 : distance(move.from, king) - distance(move.to, king);
      return (check ? 35 : 0) + closer * 8 + (capture ? 10 : 0);
    }
    case 'defensive':
      return (castles ? 50 : 0) + (forward < 0 ? 20 : 0) - (forward > 1 ? 15 : 0) - (capture ? 0 : check ? 10 : 0);
    case 'positional':
      return (castles ? 35 : 0) + (inCentre(move.to) ? 18 : 0) + ((piece.role === 'knight' || piece.role === 'bishop') && forward > 0 ? 8 : 0) - (piece.role === 'queen' ? 8 : 0);
    case 'trader':
      return capture ? 40 : 0;
    case 'storm':
      return piece.role === 'pawn' ? 18 + forward * 8 : 0;
  }
}
