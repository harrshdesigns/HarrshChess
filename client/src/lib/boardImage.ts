import type { Position } from 'chessops/chess';
import { isDrop, type Color } from 'chessops/types';
import { makeSquare, parseUci } from 'chessops/util';
import { BOARD_THEMES, pieceUrl, settings } from './settings';
import { download } from './ui';

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });

/** Draws the position on a canvas and saves it as a PNG. */
export async function exportBoardImage(pos: Position, orientation: Color, lastMove?: string) {
  const SIZE = 960;
  const square = SIZE / 8;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d')!;
  const { board, pieces, coordinates } = settings.get();
  const [light, dark] = BOARD_THEMES[board];
  const at = (sq: number): [number, number] => {
    const file = sq % 8;
    const rank = Math.floor(sq / 8);
    return orientation === 'white' ? [file * square, (7 - rank) * square] : [(7 - file) * square, rank * square];
  };
  for (let sq = 0; sq < 64; sq++) {
    g.fillStyle = ((sq % 8) + Math.floor(sq / 8)) % 2 ? light : dark;
    g.fillRect(...at(sq), square, square);
  }
  const move = lastMove ? parseUci(lastMove) : undefined;
  if (move) {
    g.fillStyle = 'rgba(155, 199, 0, 0.45)';
    for (const sq of isDrop(move) ? [move.to] : [move.from, move.to]) g.fillRect(...at(sq), square, square);
  }
  for (const [sq, piece] of pos.board) {
    g.drawImage(await loadImage(pieceUrl(pieces, piece.color, piece.role)), ...at(sq), square, square);
  }
  if (coordinates) {
    g.font = 'bold 22px system-ui, sans-serif';
    g.fillStyle = 'rgba(0,0,0,0.65)';
    for (let i = 0; i < 8; i++) {
      const file = orientation === 'white' ? i : 7 - i;
      const rank = orientation === 'white' ? 7 - i : i;
      g.fillText(makeSquare(file)[0]!, i * square + square - 18, SIZE - 6);
      g.fillText(String(rank + 1), 5, i * square + 24);
    }
  }
  canvas.toBlob(blob => blob && download('position.png', blob), 'image/png');
}
