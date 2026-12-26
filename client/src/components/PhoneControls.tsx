import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from './Icon';
import { plyLabel } from './MoveList';

/** Which popup of the side panel is up on a phone. */
export type Sheet = 'game' | 'more' | null;

/** Looking back through the moves. A new move returns the board to the present. */
export function useViewPly(total: number) {
  const [viewed, setViewed] = useState<number | null>(null);
  useEffect(() => setViewed(null), [total]);
  const ply = viewed === null ? total : Math.min(viewed, total);
  return { ply, live: ply === total, select: (n: number) => setViewed(n >= total ? null : Math.max(0, n)) };
}

/** The phone game screen: moves in a strip at the top, four controls at the bottom. Hidden elsewhere. */
export function PhoneControls({ sans, initialFen, ply, onSelect, sheet, onSheet, note, unread, label = 'Game', icon = 'flag', children }: {
  sans: string[];
  initialFen: string;
  ply: number;
  onSelect: (ply: number) => void;
  sheet: Sheet;
  onSheet: (sheet: Sheet) => void;
  /** A warning that has to show while the popups are closed. */
  note?: string;
  /** Marks the More button. */
  unread?: boolean;
  /** Name and picture of the first button. */
  label?: string;
  icon?: IconName;
  /** What has to be seen and pressed without opening a popup, shown under the board. */
  children?: React.ReactNode;
}) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = strip.current;
    const current = box?.querySelector<HTMLElement>('.current');
    if (box) box.scrollLeft = current ? current.offsetLeft - box.clientWidth / 2 : 0;
  }, [ply, sans.length]);
  // Dragging along the strip steps through the moves: to the left goes forward.
  const drag = useRef<{ x: number; ply: number; moved: boolean } | null>(null);
  const scrub = {
    onPointerDown: (e: React.PointerEvent) => (drag.current = { x: e.clientX, ply, moved: false }),
    onPointerMove: (e: React.PointerEvent) => {
      const from = drag.current;
      if (!from || (e.pointerType === 'mouse' && !e.buttons)) return;
      const steps = Math.trunc((from.x - e.clientX) / 28);
      if (!steps && !from.moved) return;
      if (!from.moved) e.currentTarget.setPointerCapture(e.pointerId);
      from.moved = true;
      onSelect(Math.max(0, Math.min(sans.length, from.ply + steps)));
    },
    onPointerUp: () => (drag.current = null),
    onPointerCancel: () => (drag.current = null),
  };
  const popup = (name: 'game' | 'more') => ({ 'aria-pressed': sheet === name, onClick: () => onSheet(sheet === name ? null : name) });
  return (
    <>
      <div className="phone-strip" ref={strip} {...scrub}>
        {sans.map((san, i) => {
          const { number, color } = plyLabel(initialFen, i);
          return (
            <span key={i}>
              {(color === 'white' || i === 0) && <em>{number}{color === 'white' ? '.' : '…'}</em>}
              <button className={ply === i + 1 ? 'current' : ''} onClick={() => onSelect(i + 1)}>{san}</button>
            </span>
          );
        })}
        {!sans.length && <span className="muted">No moves yet</span>}
      </div>
      {note && <p className="phone-note warn">{note}</p>}
      {children && <div className="phone-status">{children}</div>}
      {sheet && <button className="phone-backdrop" aria-label="Close menu" onClick={() => onSheet(null)} />}
      <div className="phone-bar" role="toolbar" aria-label="Game controls">
        <button {...popup('game')}><Icon name={icon} size={22} />{label}</button>
        <button aria-label="Back" disabled={ply === 0} onClick={() => onSelect(ply - 1)}><Icon name="prev" size={28} /></button>
        <button aria-label="Forward" disabled={ply === sans.length} onClick={() => onSelect(ply + 1)}><Icon name="next" size={28} /></button>
        <button {...popup('more')}><Icon name="zen" size={22} />More{unread && <i className="dot" />}</button>
      </div>
    </>
  );
}
