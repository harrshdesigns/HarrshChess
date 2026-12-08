import { useState } from 'react';
import { botById } from '../../../shared/bots';
import type { Ladder } from '../../../shared/ladder';

const WIDTH = 600;
const HEIGHT = 160;

/** The rating after each counted game, starting from where the profile began. */
export function RatingGraph({ ladder }: { ladder: Ladder }) {
  const [at, setAt] = useState<number | null>(null);
  if (!ladder.history.length) return <p className="muted">Finish a game against a bot, without hints or takebacks, to start your graph.</p>;
  const values = [ladder.start, ...ladder.history.map(h => h.rating)];
  const low = Math.min(...values) - 20;
  const high = Math.max(...values) + 20;
  const x = (i: number) => (i / (values.length - 1)) * WIDTH;
  const y = (v: number) => HEIGHT - ((v - low) / (high - low)) * HEIGHT;
  const line = values.map((v, i) => `${x(i)},${y(v)}`).join(' ');
  const point = at ? ladder.history[at - 1] : null;

  return (
    <div className="rating-graph" data-testid="rating-graph">
      <div className="muted row spread"><span>Highest {Math.max(...values)}</span><span>{ladder.history.length} games</span></div>
      <div
        className="plot"
        onPointerMove={e => {
          const box = e.currentTarget.getBoundingClientRect();
          setAt(Math.round(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * (values.length - 1)));
        }}
        onPointerLeave={() => setAt(null)}
      >
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={`Rating from ${ladder.start} to ${ladder.rating}`}>
          <polygon className="area" points={`0,${HEIGHT} ${line} ${WIDTH},${HEIGHT}`} />
          <polyline className="line" points={line} />
        </svg>
        {at !== null && <i className="dot" style={{ left: `${(x(at) / WIDTH) * 100}%`, top: `${(y(values[at]!) / HEIGHT) * 100}%` }} />}
      </div>
      <div className="muted row spread"><span>Lowest {Math.min(...values)}</span>
        <span>
          {point
            ? `${new Date(point.date).toLocaleDateString()} · ${point.score === 1 ? 'beat' : point.score === 0 ? 'lost to' : 'drew'} ${botById(point.bot).name} · ${point.rating} (${point.delta >= 0 ? '+' : ''}${point.delta})`
            : at === 0 ? `Started at ${ladder.start}` : `Now ${ladder.rating}`}
        </span>
      </div>
    </div>
  );
}
