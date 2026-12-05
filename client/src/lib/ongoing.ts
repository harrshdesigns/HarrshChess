// An unfinished pass-and-play or computer game, kept so it survives a refresh and can move to the miniplayer.
import { holdClock, resumeClock, type ClockState } from '../../../shared/clock';
import { readLocal, writeLocal } from './store';

export interface Ongoing<Setup> {
  setup: Setup;
  moves: { uci: string; clock?: number }[];
  clock: ClockState | null;
  /** Clock times before each move, for takebacks. */
  history: ClockState['remaining'][];
}

const key = (computer: boolean) => `lanchess:ongoing:${computer ? 'computer' : 'local'}`;

export function saveOngoing<S>(computer: boolean, game: Ongoing<S>): void {
  const clock = game.clock && structuredClone(game.clock);
  // Time stops while the game is put away.
  if (clock) holdClock(clock, Date.now());
  writeLocal(key(computer), { ...game, clock });
}

export function loadOngoing<S>(computer: boolean): Ongoing<S> | null {
  return readLocal<Ongoing<S> | null>(key(computer), null);
}

export function restartClock(clock: ClockState): ClockState {
  const copy = structuredClone(clock);
  if (copy.running) resumeClock(copy, Date.now());
  return copy;
}

export function clearOngoing(computer: boolean): void {
  try {
    localStorage.removeItem(key(computer));
  } catch {
    // Storage blocked: nothing was saved either.
  }
}
