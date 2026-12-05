// Player names kept in this browser, for the website build which has no host PC to keep them.
import { cleanName } from '../../../shared/protocol';
import { readLocal, writeLocal } from './store';

const KEY = 'lanchess:profiles';

export const playerList = () => readLocal<string[]>(KEY, []);

/** Returns whether any new name was added. */
export function addPlayers(raw: string[]): boolean {
  const names = playerList();
  const fresh = [...new Set(raw.map(cleanName))].filter(n => n && n !== '?' && !names.includes(n));
  if (fresh.length) writeLocal(KEY, [...names, ...fresh].slice(0, 200));
  return fresh.length > 0;
}

export function removePlayer(name: string): void {
  writeLocal(KEY, playerList().filter(n => n !== name));
}
