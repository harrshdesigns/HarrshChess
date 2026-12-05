import { useState } from 'react';
import { CLASS_INFO } from '../../../shared/analysisConfig';
import { formatScore, whiteWin } from '../../../shared/eval';
import type { Review } from '../engine/review';
import { plyLabel } from './MoveList';

const W = 600;
const H = 120;

/** White's winning chances over the game: one series, filled from the bottom, with an even-game midline. */
export function EvalGraph({ review, initialFen, ply, onSelect }: { review: Review; initialFen: string; ply: number; onSelect: (ply: number) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const last = Math.max(1, review.scores.length - 1);
  const x = (i: number) => (i / last) * W;
  const y = (i: number) => H - (whiteWin(review.scores[i]!) / 100) * H;
  const line = review.scores.map((_, i) => `${i ? 'L' : 'M'}${x(i)},${y(i)}`).join(' ');
  const indexAt = (e: React.MouseEvent) => {
    const box = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.round(((e.clientX - box.left) / box.width) * last)));
  };
  const label = (i: number) => {
    if (i === 0) return `Start · ${formatScore(review.scores[0]!)}`;
    const move = review.moves[i - 1]!;
    const { number, color } = plyLabel(initialFen, i - 1);
    return `${number}${color === 'white' ? '.' : '…'} ${move.san} · ${formatScore(review.scores[i]!)} · ${CLASS_INFO[move.kind].label}`;
  };
  const percent = (i: number) => `${(i / last) * 100}%`;
  const focus = hover ?? ply;
  return (
    <div className="eval-graph">
      <div
        className="plot"
        role="img"
        aria-label="Evaluation graph. Click to jump to a move."
        onMouseMove={e => setHover(indexAt(e))}
        onMouseLeave={() => setHover(null)}
        onClick={e => onSelect(indexAt(e))}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          <path className="area" d={`${line} L${W},${H} L0,${H} Z`} />
          <line className="mid" x1="0" x2={W} y1={H / 2} y2={H / 2} />
          <path className="line" d={line} />
        </svg>
        <span className="cursor" style={{ left: percent(Math.min(focus, last)) }} />
        {review.moves.map((m, i) =>
          m.kind === 'inaccuracy' || m.kind === 'mistake' || m.kind === 'blunder' ? (
            <span key={i} className="mark" style={{ left: percent(i + 1), top: `${(y(i + 1) / H) * 100}%`, background: CLASS_INFO[m.kind].color }} />
          ) : null,
        )}
      </div>
      <div className="muted graph-label">{label(Math.min(focus, last))}</div>
      <div className="legend">
        {(['inaccuracy', 'mistake', 'blunder'] as const).map(k => (
          <span key={k}><i style={{ background: CLASS_INFO[k].color }} /> {CLASS_INFO[k].glyph} {CLASS_INFO[k].label}</span>
        ))}
      </div>
    </div>
  );
}
