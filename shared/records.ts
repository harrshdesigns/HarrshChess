import type { VariantId } from './variants';
import type { EndReason } from './game';

export type GameSource = 'lan' | 'local' | 'computer' | 'import' | 'analysis';

export interface GameSummary {
  id: string;
  date: number;
  white: string;
  black: string;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  reason: EndReason | null;
  variant: VariantId;
  source: GameSource;
  rated: boolean;
  plies: number;
}

export interface StoredGame extends GameSummary {
  pgn: string;
}

export interface ProfileStats {
  name: string;
  elo: number;
  games: number;
  wins: number;
  draws: number;
  losses: number;
  headToHead: Record<string, { wins: number; draws: number; losses: number }>;
}

export const START_ELO = 1500;
const K = 24;

export function eloDelta(own: number, other: number, score: number): number {
  return K * (score - 1 / (1 + 10 ** ((other - own) / 400)));
}

/** Stats and Elo are derived from the game history, so deleting a game also removes its effect. */
export function computeProfiles(names: string[], games: GameSummary[]): ProfileStats[] {
  const profiles = new Map<string, ProfileStats>(
    names.map(name => [name, { name, elo: START_ELO, games: 0, wins: 0, draws: 0, losses: 0, headToHead: {} }]),
  );
  for (const g of [...games].sort((a, b) => a.date - b.date)) {
    if (g.result === '*' || g.white === g.black || g.source === 'import' || g.source === 'computer') continue;
    const white = profiles.get(g.white);
    const black = profiles.get(g.black);
    if (!white || !black) continue;
    const score = g.result === '1-0' ? 1 : g.result === '0-1' ? 0 : 0.5;
    if (g.rated) {
      const delta = eloDelta(white.elo, black.elo, score);
      white.elo += delta;
      black.elo -= delta;
    }
    for (const [p, other, s] of [[white, black, score], [black, white, 1 - score]] as const) {
      const record = (p.headToHead[other.name] ??= { wins: 0, draws: 0, losses: 0 });
      const key = s === 1 ? 'wins' : s === 0 ? 'losses' : 'draws';
      p.games++;
      p[key]++;
      record[key]++;
    }
  }
  return [...profiles.values()].map(p => ({ ...p, elo: Math.round(p.elo) }));
}
