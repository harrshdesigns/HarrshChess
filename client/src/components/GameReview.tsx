import { rememberMistakes } from '../lib/training';
import type { Color } from 'chessops/types';
import { useEffect, useRef } from 'react';
import { CLASS_INFO, type MoveClass } from '../../../shared/analysisConfig';
import type { VariantId } from '../../../shared/variants';
import { openAnalysis } from '../lib/handoff';
import { useReview } from './ReviewPanel';

/** Lighter than live analysis, so the summary is ready soon after the game. */
export const REVIEW_DEPTH = 12;

const KINDS: MoveClass[] = ['best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'blunder'];

/** Accuracy and move counts, worked out as soon as a game ends. */
export function GameReview({ variant, initialFen, ucis, names, pgn }: {
  variant: VariantId;
  initialFen: string;
  ucis: string[];
  names: Record<Color, string>;
  pgn: () => string;
}) {
  const state = useReview(variant, initialFen, ucis, true, REVIEW_DEPTH);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    state.start();
  });
  const { review } = state;
  useEffect(() => {
    if (review) rememberMistakes(variant, review, names);
  }, [review]);

  return (
    <section className="card game-review" data-testid="game-review">
      <strong>Game Review</strong>
      {!review && !state.error && (
        <>
          <p className="muted">Reviewing your game… {Math.round(state.progress * 100)}%</p>
          <progress value={state.progress} max={1} />
        </>
      )}
      {state.error && <p className="warn">{state.error}</p>}
      {review && (
        <>
          <table>
            <thead><tr><th /><th>{names.white}</th><th>{names.black}</th></tr></thead>
            <tbody>
              <tr className="accuracy">
                <td>Accuracy</td>
                {(['white', 'black'] as const).map(c => {
                  // With only book or forced moves there is nothing to judge.
                  const judged = review.moves.some(m => m.color === c && m.kind !== 'book' && m.kind !== 'forced');
                  return <td key={c}><b className={c}>{judged ? review.sides[c].accuracy.toFixed(1) : '–'}</b></td>;
                })}
              </tr>
              {KINDS.map(kind => (
                <tr key={kind}>
                  <td><span className="kind" style={{ background: CLASS_INFO[kind].color }}>{CLASS_INFO[kind].glyph}</span>{CLASS_INFO[kind].label}</td>
                  <td>{review.sides.white.counts[kind] ?? 0}</td>
                  <td>{review.sides.black.counts[kind] ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="primary big" onClick={() => openAnalysis({ pgn: pgn(), review: true })}>Review moves</button>
        </>
      )}
    </section>
  );
}
