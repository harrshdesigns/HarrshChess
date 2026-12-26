// Daily puzzle, streaks, puzzle rush and achievements. No browser here, so it is easy to test.
import type { Color } from 'chessops/types';
import { isBotName } from './bots';

/** The day as the player sees it, not in UTC. */
export const dayOf = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export const dayBefore = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return dayOf(new Date(y!, m! - 1, d! - 1));
};

/** Which of `count` puzzles belongs to `day`: the same on every device. */
export function dailyIndex(day: string, count: number): number {
  let hash = 2166136261;
  for (const c of day) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  return (hash >>> 0) % count;
}

export interface Daily {
  last: string;
  streak: number;
  best: number;
}

export function solveDaily(daily: Daily, today: string): Daily {
  if (daily.last === today) return daily;
  const streak = daily.last === dayBefore(today) ? daily.streak + 1 : 1;
  return { last: today, streak, best: Math.max(streak, daily.best) };
}

/** A streak lasts until a whole day goes by without a solve. */
export const streakNow = (daily: Daily, today: string) => (daily.last === today || daily.last === dayBefore(today) ? daily.streak : 0);

/** The colours of a game whose mistakes are the player's own to practise. */
export function myColors(names: Record<Color, string>, me: string): Color[] {
  const colors: Color[] = ['white', 'black'];
  const named = colors.filter(c => names[c] === (me || 'Player'));
  if (named.length) return named;
  return colors.filter(c => !isBotName(names[c]));
}

export interface Record_ {
  games: number;
  wins: number;
  botsBeaten: number;
  puzzles: number;
  streak: number;
  rush: number;
  lessons: number;
  fixed: number;
}

const AWARDS: [name: string, what: string, field: keyof Record_, need: number][] = [
  ['First game', 'Finish a game', 'games', 1],
  ['Regular', 'Finish 25 games', 'games', 25],
  ['First win', 'Win a game', 'wins', 1],
  ['Winner', 'Win 10 games', 'wins', 10],
  ['First crown', 'Beat a bot', 'botsBeaten', 1],
  ['Crown collector', 'Beat 8 bots', 'botsBeaten', 8],
  ['Puzzler', 'Solve 10 puzzles', 'puzzles', 10],
  ['Tactician', 'Solve 100 puzzles', 'puzzles', 100],
  ['Three in a row', 'A 3-day puzzle streak', 'streak', 3],
  ['A full week', 'A 7-day puzzle streak', 'streak', 7],
  ['Quick eye', 'Score 10 in puzzle rush', 'rush', 10],
  ['Lightning', 'Score 20 in puzzle rush', 'rush', 20],
  ['Student', 'Finish 3 lessons', 'lessons', 3],
  ['Graduate', 'Finish 12 lessons', 'lessons', 12],
  ['Lesson learned', 'Put right 5 of your mistakes', 'fixed', 5],
];

export const awards = (record: Record_) =>
  AWARDS.map(([name, what, field, need]) => ({ name, what, have: Math.min(record[field], need), need, done: record[field] >= need }));
