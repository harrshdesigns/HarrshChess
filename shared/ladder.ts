// A player's rating against the bots, worked out from the games kept on this device.
import { BOTS, botPgnName } from './bots';
import { eloDelta, type GameSummary } from './records';

export const DEFAULT_RATING = 800;
/** Ratings move faster while there is little to go on. */
const PROVISIONAL_GAMES = 20;

export interface RatingPoint {
  date: number;
  rating: number;
  /** Change from this game. */
  delta: number;
  bot: string;
  score: number;
}

export interface Ladder {
  rating: number;
  start: number;
  history: RatingPoint[];
  wins: number;
  draws: number;
  losses: number;
  /** Ids of the bots beaten at least once. */
  beaten: Set<string>;
}

/** Only unassisted games count (`rated`): no hint, no takeback, normal starting position. */
export function botLadder(games: GameSummary[], player: string, start = DEFAULT_RATING): Ladder {
  const byName = new Map(BOTS.map(b => [botPgnName(b), b]));
  const ladder: Ladder = { rating: start, start, history: [], wins: 0, draws: 0, losses: 0, beaten: new Set() };
  let rating = start;
  for (const g of [...games].sort((a, b) => a.date - b.date)) {
    if (g.source !== 'computer' || !g.rated || g.result === '*') continue;
    const white = g.white === player;
    const bot = byName.get(white ? g.black : g.white);
    if (!bot || (!white && g.black !== player)) continue;
    const score = g.result === '1/2-1/2' ? 0.5 : (g.result === '1-0') === white ? 1 : 0;
    const speed = ladder.history.length < PROVISIONAL_GAMES ? 2 : 1;
    const next = Math.max(100, rating + eloDelta(rating, bot.elo, score) * speed);
    ladder.history.push({ date: g.date, rating: Math.round(next), delta: Math.round(next) - Math.round(rating), bot: bot.id, score });
    rating = next;
    if (score === 1) {
      ladder.wins++;
      ladder.beaten.add(bot.id);
    } else if (score === 0) ladder.losses++;
    else ladder.draws++;
  }
  ladder.rating = Math.round(rating);
  return ladder;
}
