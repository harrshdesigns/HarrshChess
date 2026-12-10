import { Icon } from './Icon';
import type { Color } from 'chessops/types';
import { useEffect, useRef } from 'react';

/** Move number and side for ply `index` (0-based) of a game starting at `initialFen`. */
export function plyLabel(initialFen: string, index: number): { number: number; color: Color } {
  const fields = initialFen.split(' ');
  const offset = fields[1] === 'b' ? 1 : 0;
  const start = Number(fields[fields.length - 1]) || 1;
  const ply = index + offset;
  return { number: start + Math.floor(ply / 2), color: ply % 2 ? 'black' : 'white' };
}

export function MoveList({ sans, initialFen, ply, onSelect }: {
  sans: string[];
  initialFen: string;
  /** Number of moves shown on the board. */
  ply: number;
  onSelect: (ply: number) => void;
}) {
  const flow = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Scroll only the list itself, never the page.
    const box = flow.current;
    const current = box?.querySelector<HTMLElement>('.current');
    if (!box || !current) return;
    box.scrollTop = Math.max(0, current.offsetTop - box.offsetTop - box.clientHeight / 2);
  }, [ply, sans.length]);
  return (
    <div className="moves">
      <div className="move-flow" ref={flow}>
        {sans.map((san, i) => {
          const { number, color } = plyLabel(initialFen, i);
          return (
            <span key={i} className="move-item">
              {(color === 'white' || i === 0) && <em>{number}{color === 'white' ? '.' : '…'}</em>}
              <button className={`move ${color}${ply === i + 1 ? ' current' : ''}`} onClick={() => onSelect(i + 1)}>{san}</button>
            </span>
          );
        })}
        {!sans.length && <span className="muted">No moves yet</span>}
      </div>
      <MoveNav total={sans.length} ply={ply} onSelect={onSelect} />
    </div>
  );
}

/** First, back, forward and last move. */
export function MoveNav({ total, ply, onSelect, className = '' }: {
  total: number;
  ply: number;
  onSelect: (ply: number) => void;
  className?: string;
}) {
  return (
    <div className={`row nav ${className}`}>
      <button onClick={() => onSelect(0)} title="Start (↑)" aria-label="Start"><Icon name="first" /></button>
      <button onClick={() => onSelect(Math.max(0, ply - 1))} title="Back (←)" aria-label="Back"><Icon name="prev" /></button>
      <button onClick={() => onSelect(Math.min(total, ply + 1))} title="Forward (→)" aria-label="Forward"><Icon name="next" /></button>
      <button onClick={() => onSelect(total)} title="End (↓)" aria-label="End"><Icon name="last" /></button>
    </div>
  );
}
