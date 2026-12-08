import { isBotName } from './bots';
// Win rates from one player's point of view, worked out from a list of saved games.
import { importPgn, mainline } from './pgn';
import type { StoredGame } from './records';
import { VARIANTS } from './variants';

export interface Tally {
  label: string;
  games: number;
  wins: number;
  draws: number;
  losses: number;
}

export interface Stats {
  total: Tally;
  colours: Tally[];
  variants: Tally[];
  openings: Tally[];
}

/** A draw counts as half a win. */
export const winRate = (t: Tally) => (t.games ? Math.round(((t.wins + t.draws / 2) / t.games) * 100) : 0);

const tally = (label: string): Tally => ({ label, games: 0, wins: 0, draws: 0, losses: 0 });

/** Finished games that were really played (not analysis saves), with both sides distinct. */
export const countable = (g: StoredGame) => g.result !== '*' && g.source !== 'analysis' && g.white !== g.black;

export function playerNames(games: StoredGame[]): string[] {
  const counts = new Map<string, number>();
  for (const g of games.filter(countable)) {
    for (const name of [g.white, g.black]) {
      if (name !== '?' && !isBotName(name)) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/** The FEN of every position in a game's main line, start included. */
export function fensOf(g: StoredGame): string[] {
  try {
    const parsed = importPgn(g.pgn)[0]!;
    return [parsed.initialFen, ...mainline(parsed.tree).map(m => m.fen)];
  } catch {
    return [];
  }
}

export function computeStats(games: StoredGame[], name: string, openingOfGame: (g: StoredGame) => string | null): Stats {
  const total = tally('All games');
  const colours = [tally('White'), tally('Black')];
  const variants = new Map<string, Tally>();
  const openings = new Map<string, Tally>();
  const row = (map: Map<string, Tally>, label: string) => map.get(label) ?? map.set(label, tally(label)).get(label)!;

  for (const g of games.filter(countable)) {
    if (g.white !== name && g.black !== name) continue;
    const white = g.white === name;
    const key = g.result === '1/2-1/2' ? 'draws' : (g.result === '1-0') === white ? 'wins' : 'losses';
    const opening = g.variant === 'standard' ? openingOfGame(g) : null;
    const rows = [total, colours[white ? 0 : 1]!, row(variants, VARIANTS[g.variant].name)];
    if (opening) rows.push(row(openings, opening));
    for (const t of rows) {
      t.games++;
      t[key]++;
    }
  }
  const sorted = (map: Map<string, Tally>) => [...map.values()].sort((a, b) => b.games - a.games || a.label.localeCompare(b.label));
  return { total, colours, variants: sorted(variants), openings: sorted(openings) };
}

/** "B01 · Scandinavian Defense: Modern" -> "Scandinavian Defense", so lines of one opening add up. */
export const openingFamily = (name: string) => name.replace(/^[A-E]\d\d · /, '').split(':')[0]!;
