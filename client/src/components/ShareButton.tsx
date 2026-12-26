import type { Position } from 'chessops/chess';
import type { Color } from 'chessops/types';
import { useState } from 'react';
import { shareGame } from '../lib/boardImage';
import { Icon } from './Icon';

/** Sends the board and the moves to another app. */
export function ShareButton({ pos, orientation, lastMove, pgn }: { pos: Position; orientation: Color; lastMove?: string; pgn: () => string }) {
  const [note, setNote] = useState('');
  return (
    <button type="button" onClick={() => void shareGame(pos, orientation, lastMove, pgn()).then(setNote)}>
      <Icon name="share" /> {note || 'Share'}
    </button>
  );
}
