// Everything this browser keeps about the player, in one file that another device can read.
import type { StoredGame } from '../../../shared/records';

const PREFIX = 'lanchess:';
/** Seats in rooms and open windows belong to this browser alone. */
const LOCAL_ONLY = /^lanchess:(token|online-token|online-room|mini):/;

export type Data = Record<string, string>;

export function makeBackup(storage: Storage = localStorage): string {
  const data: Data = {};
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)!;
    if (key.startsWith(PREFIX) && !LOCAL_ONLY.test(key)) data[key] = storage.getItem(key)!;
  }
  return JSON.stringify({ app: 'lanchess', version: 1, data });
}

export function readBackup(text: string): Data {
  let file: { app?: unknown; data?: unknown };
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error('That is not a LAN Chess backup.');
  }
  if (file?.app !== 'lanchess' || typeof file.data !== 'object' || !file.data) throw new Error('That is not a LAN Chess backup.');
  return Object.fromEntries(Object.entries(file.data).filter((e): e is [string, string] =>
    e[0].startsWith(PREFIX) && !LOCAL_ONLY.test(e[0]) && typeof e[1] === 'string'));
}

const union = <T,>(a: T[], b: T[]) => [...new Set([...a, ...b])];

/** Games, players, profiles and puzzles are added to what is here; settings are taken from the file. */
export function mergeValue(key: string, here: string | null, file: string): string {
  if (here === null) return file;
  try {
    const a = JSON.parse(here);
    const b = JSON.parse(file);
    if (key === 'lanchess:games') {
      const byId = new Map((a as StoredGame[]).concat(b as StoredGame[]).map(g => [g.id, g]));
      return JSON.stringify([...byId.values()].sort((x, y) => y.date - x.date));
    }
    if (key === 'lanchess:profiles' || key === 'lanchess:lessons') return JSON.stringify(union(a, b));
    if (key === 'lanchess:mistakes') return JSON.stringify([...new Map([...a, ...b].map((m: { fenBefore: string; uci: string }) => [`${m.fenBefore} ${m.uci}`, m])).values()]);
    // This device keeps its own friend code; the friends themselves are added together.
    if (key === 'lanchess:friends') return JSON.stringify({ ...a, list: [...new Map([...(b.list ?? []), ...(a.list ?? [])].map((f: { code: string }) => [f.code, f])).values()] });
    if (key === 'lanchess:fixed') return JSON.stringify(Math.max(a, b));
    if (key === 'lanchess:rush') return JSON.stringify(Object.fromEntries(union(Object.keys(a), Object.keys(b)).map(k => [k, Math.max(a[k] ?? 0, b[k] ?? 0)])));
    if (key === 'lanchess:daily') return JSON.stringify({ ...(a.last > b.last ? a : b), best: Math.max(a.best, b.best) });
    if (key === 'lanchess:cards') return JSON.stringify({ ...a, ...b });
    if (key === 'lanchess:puzzles') return JSON.stringify({ ...a, ...b, solved: union(a.solved, b.solved), failed: union(a.failed, b.failed) });
  } catch {
    // Damaged data here: the file's copy replaces it.
  }
  return file;
}

export function restore(data: Data, storage: Storage = localStorage): void {
  for (const [key, value] of Object.entries(data)) storage.setItem(key, mergeValue(key, storage.getItem(key), value));
}
