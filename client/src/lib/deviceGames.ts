// This device's own game history, kept in the browser. The host PC keeps its separate copy.
import { importPgn } from '../../../shared/pgn';
import type { GameSource, StoredGame } from '../../../shared/records';
import { summarise } from '../../../shared/summary';
import { addPlayers } from './players';
import { readLocal } from './store';

const KEY = 'lanchess:games';
const MAX_GAMES = 2000;

export const deviceGames = (): StoredGame[] => readLocal<StoredGame[]>(KEY, []);

/** Newest first. The oldest games are dropped when the browser's storage is full. */
function write(games: StoredGame[]): void {
  let keep = games.slice(0, MAX_GAMES);
  for (;;) {
    try {
      localStorage.setItem(KEY, JSON.stringify(keep));
      return;
    } catch {
      if (keep.length <= 1) throw new Error('This browser does not allow saving games');
      keep = keep.slice(0, Math.floor(keep.length * 0.9));
    }
  }
}

// Plain HTTP is not a secure context, so crypto.randomUUID is not available on the second PC.
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Saves every game in `pgn`. A given `id` is only ever stored once. */
export function saveDeviceGames(pgn: string, source: GameSource, rated = false, id?: string): number {
  const games = deviceGames();
  if (id && games.some(g => g.id === id)) return 0;
  const added = importPgn(pgn).slice(0, 1000).map((g, i) => ({ id: id && !i ? id : newId(), ...summarise(g, source, rated) }));
  write([...added, ...games]);
  if (source === 'lan' || source === 'local') addPlayers(added.flatMap(g => [g.white, g.black]));
  return added.length;
}

export function deleteDeviceGame(id: string): void {
  write(deviceGames().filter(g => g.id !== id));
}
