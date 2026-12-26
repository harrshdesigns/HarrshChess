// What the player has done in training, kept in this browser.
import type { Color } from 'chessops/types';
import { botLadder } from '../../../shared/ladder';
import { dayOf, myColors, solveDaily, type Daily } from '../../../shared/training';
import type { VariantId } from '../../../shared/variants';
import type { Review, ReviewedMove } from '../engine/review';
import { deviceGames } from './deviceGames';
import { settings } from './settings';
import { readLocal, writeLocal } from './store';

export const daily = () => readLocal<Daily>('lanchess:daily', { last: '', streak: 0, best: 0 });
export const solvedToday = () => writeLocal('lanchess:daily', solveDaily(daily(), dayOf(new Date())));

export const rushBest = () => readLocal<Record<string, number>>('lanchess:rush', {});
export const saveRush = (minutes: number, score: number) =>
  writeLocal('lanchess:rush', { ...rushBest(), [minutes]: Math.max(score, rushBest()[minutes] ?? 0) });

export const lessonsDone = () => readLocal<string[]>('lanchess:lessons', []);
export const finishLesson = (id: string) => writeLocal('lanchess:lessons', [...new Set([...lessonsDone(), id])]);

export type Mistake = Pick<ReviewedMove, 'fenBefore' | 'san' | 'uci' | 'best' | 'before' | 'color'> & { variant: VariantId };

export const mistakeId = (m: Pick<Mistake, 'fenBefore' | 'uci'>) => `${m.fenBefore} ${m.uci}`;
export const myMistakes = () => readLocal<Mistake[]>('lanchess:mistakes', []);
const fixedCount = () => readLocal('lanchess:fixed', 0);

/** Keeps the player's mistakes and blunders from a reviewed game, newest first. */
export function rememberMistakes(variant: VariantId, review: Review, names: Record<Color, string>): void {
  const mine = myColors(names, settings.get().name);
  const found = review.moves
    .filter(m => mine.includes(m.color) && (m.kind === 'mistake' || m.kind === 'blunder'))
    .map(({ fenBefore, san, uci, best, before, color }) => ({ fenBefore, san, uci, best, before, color, variant }));
  if (!found.length) return;
  const all = new Map([...found, ...myMistakes()].map(m => [mistakeId(m), m]));
  writeLocal('lanchess:mistakes', [...all.values()].slice(0, 200));
}

export function fixMistake(mistake: Mistake): void {
  writeLocal('lanchess:mistakes', myMistakes().filter(m => mistakeId(m) !== mistakeId(mistake)));
  writeLocal('lanchess:fixed', fixedCount() + 1);
}

/** Everything the achievements are worked out from. */
export function record(player: string) {
  const games = deviceGames().filter(g => (g.white === player || g.black === player) && g.result !== '*');
  return {
    games: games.length,
    wins: games.filter(g => g.result === (g.white === player ? '1-0' : '0-1')).length,
    botsBeaten: botLadder(deviceGames(), player).beaten.size,
    puzzles: readLocal<{ solved: string[] }>('lanchess:puzzles', { solved: [] }).solved.length,
    streak: daily().best,
    rush: Math.max(0, ...Object.values(rushBest())),
    lessons: lessonsDone().length,
    fixed: fixedCount(),
  };
}
