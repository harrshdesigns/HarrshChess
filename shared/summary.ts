// Turning PGN into history entries and searching them. Used by the host's store and by each device's own history.
import { REASON_TEXT, type EndReason } from './game';
import { mainline, treeToPgn, type ParsedGame } from './pgn';
import { cleanName } from './protocol';
import type { GameSource, StoredGame } from './records';

export interface GameFilter {
  q?: string;
  result?: string;
  variant?: string;
  source?: string;
  player?: string;
}

export function summarise(g: ParsedGame, source: GameSource, rated: boolean): Omit<StoredGame, 'id'> {
  const h = (key: string) => cleanName(g.headers.get(key) ?? '') || '?';
  const result = g.headers.get('Result');
  const reason = g.headers.get('Termination');
  const parsed = Date.parse((g.headers.get('Date') ?? '').replace(/\./g, '-'));
  return {
    // Imports keep their own date; games saved live are stamped now.
    date: source === 'import' && !Number.isNaN(parsed) ? parsed : Date.now(),
    white: h('White'),
    black: h('Black'),
    result: result === '1-0' || result === '0-1' || result === '1/2-1/2' ? result : '*',
    reason: reason && reason in REASON_TEXT ? (reason as EndReason) : null,
    variant: g.variant,
    source,
    rated,
    plies: mainline(g.tree).length,
    pgn: treeToPgn(g.headers, g.tree, g.comments),
  };
}

/** The games matching `filter`, newest first. */
export function filterGames(games: Iterable<StoredGame>, filter: GameFilter = {}): StoredGame[] {
  const q = filter.q?.toLowerCase();
  return [...games]
    .filter(
      g =>
        (!filter.result || g.result === filter.result) &&
        (!filter.variant || g.variant === filter.variant) &&
        (!filter.source || g.source === filter.source) &&
        (!filter.player || g.white === filter.player || g.black === filter.player) &&
        (!q || `${g.white} ${g.black} ${g.reason ? REASON_TEXT[g.reason] : ''} ${g.pgn}`.toLowerCase().includes(q)),
    )
    .sort((a, b) => b.date - a.date);
}

export const joinPgn = (games: StoredGame[]) => games.map(g => g.pgn.trim()).join('\n\n') + '\n';
