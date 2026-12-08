import type { Color } from 'chessops/types';
import { useState } from 'react';
import { REASON_TEXT, type GameResult } from '../../../shared/game';
import { Icon } from './Icon';

/**
 * The sign over the board when a game ends: how it ended and who won.
 * `me` is the viewer's colour; without one (pass and play, spectators) the winner is named.
 */
export function ResultBanner({ result, me, names, children }: {
  result: GameResult;
  me: Color | null;
  names: Record<Color, string>;
  /** A rating change or a button under the verdict. */
  children?: React.ReactNode;
}) {
  const [closed, setClosed] = useState(false);
  if (closed || result.reason === 'aborted') return null;
  const { winner, reason } = result;
  const verdict = !winner ? 'Draw' : !me ? `${names[winner]} wins` : winner === me ? 'Victory!' : 'Defeat';
  const mood = !winner ? 'drawn' : me && winner !== me ? 'lost' : 'won';
  return (
    <div className="result-banner">
      <div className={`result-sign ${mood}`} role="status" data-testid="result-banner">
        <button className="icon-button close" aria-label="Close result" onClick={() => setClosed(true)}><Icon name="close" /></button>
        {mood === 'won' && <Icon name="trophy" size={44} />}
        <strong>{reason === 'checkmate' ? 'Checkmate!' : REASON_TEXT[reason]}</strong>
        <span>{verdict}</span>
        {children && <div className="result-actions">{children}</div>}
      </div>
    </div>
  );
}
