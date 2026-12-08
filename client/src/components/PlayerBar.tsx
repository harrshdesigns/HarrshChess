import { Icon } from './Icon';
import type { Position } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { ROLES, type Color, type Role } from 'chessops/types';
import { opposite } from 'chessops/util';
import { useEffect, useRef, useState } from 'react';
import { formatClock } from '../../../shared/clock';
import type { Title } from '../../../shared/protocol';
import { cards } from '../lib/profiles';
import { ProfileFace, TitleTag } from './Profile';
import { pieceUrl, useSettings } from '../lib/settings';
import { playSound } from '../lib/sounds';

const VALUE: Record<Role, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

/** Pieces `color` has captured, and its material lead. */
export function material(pos: Position, initialFen: string, color: Color) {
  const start = parseFen(initialFen).unwrap().board;
  const other = opposite(color);
  const captured: Role[] = [];
  let lead = 0;
  for (const role of ROLES) {
    const missing = start.pieces(other, role).size() - pos.board.pieces(other, role).size();
    for (let i = 0; i < missing; i++) captured.push(role);
    lead += VALUE[role] * (pos.board.pieces(color, role).size() - pos.board.pieces(other, role).size());
  }
  return { captured, lead };
}

export interface ClockView {
  ms: number;
  running: boolean;
  delay: number;
  /** ms until a held clock restarts; -1 = frozen; null = not held. */
  hold: number | null;
  /** performance.now() when these numbers were true. */
  at: number;
}

export function Clock({ view, warn }: { view: ClockView; warn?: boolean }) {
  const [now, setNow] = useState(() => performance.now());
  const warned = useRef(false);
  useEffect(() => {
    if (!view.running) return;
    setNow(performance.now());
    const timer = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(timer);
  }, [view.running, view.at]);
  let elapsed = view.running ? Math.max(0, now - view.at) : 0;
  const held = view.running && view.hold !== null && (view.hold < 0 || elapsed < view.hold);
  if (view.running && view.hold !== null) elapsed = view.hold < 0 ? 0 : Math.max(0, elapsed - view.hold);
  const delay = Math.max(0, view.delay - elapsed);
  const ms = Math.max(0, view.ms - Math.max(0, elapsed - view.delay));
  const low = ms < 20_000;
  useEffect(() => {
    if (warn && view.running && low && !warned.current) {
      warned.current = true;
      playSound('low');
    }
    if (!low) warned.current = false;
  }, [low, view.running, warn]);
  return (
    <div className={`clock${view.running ? ' running' : ''}${low ? ' low' : ''}`}>
      {held && <small title="Clock paused"><Icon name="pause" size={13} /></small>}
      {view.running && delay > 0 && <small>delay {Math.ceil(delay / 1000)} </small>}
      <span className="time">{formatClock(ms)}</span>
    </div>
  );
}

export interface PlayerBarProps {
  color: Color;
  name: string;
  pos: Position;
  initialFen: string;
  clock?: ClockView | null;
  warn?: boolean;
  extra?: React.ReactNode;
  /** A picture for the player; without one, their profile picture or initial is shown. */
  avatar?: React.ReactNode;
  /** null = no title; left out = the title of the profile with this name on this device. */
  title?: Title | null;
}

export function PlayerBar({ color, name, pos, initialFen, clock, warn, extra, avatar, title }: PlayerBarProps) {
  const card = cards.use()[name];
  const s = useSettings();
  const { captured, lead } = material(pos, initialFen, color);
  const checks = pos.remainingChecks;
  return (
    <div className={`player${pos.turn === color ? ' to-move' : ''}`} data-color={color}>
      {avatar ?? <ProfileFace name={name} tone={color} />}
      <div className="player-info">
        <div className="player-name">
          <TitleTag title={title === undefined ? card?.title : title} />
          <strong>{name}</strong>
          {extra}
          {checks && <span className="badge">checks given: {3 - checks[color]}/3</span>}
        </div>
        <div className="captured">
          {!s.blindfold && captured.map((role, i) => <img key={i} src={pieceUrl(s.pieces, opposite(color), role)} alt={role} />)}
          {lead > 0 && <span>+{lead}</span>}
        </div>
      </div>
      {clock && <Clock view={clock} warn={warn} />}
    </div>
  );
}
