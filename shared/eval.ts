import type { Color } from 'chessops/types';
import { CP_CAP, THRESHOLDS, type MoveClass } from './analysisConfig';

/** Engine score from White's point of view. `mate: 0` means the side given by `cp` sign is already mated. */
export interface Score {
  cp?: number;
  mate?: number;
}

export function winPercent(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Win chance of White, 0-100. */
export function whiteWin(score: Score): number {
  if (score.mate !== undefined) {
    if (score.mate === 0) return (score.cp ?? 0) > 0 ? 100 : 0;
    return score.mate > 0 ? 100 : 0;
  }
  return winPercent(score.cp ?? 0);
}

export function clampedCp(score: Score): number {
  if (score.mate !== undefined) return whiteWin(score) > 50 ? CP_CAP : -CP_CAP;
  return Math.max(-CP_CAP, Math.min(CP_CAP, score.cp ?? 0));
}

export const forColor = (value: number, color: Color) => (color === 'white' ? value : -value);

export function winDrop(before: Score, after: Score, mover: Color): number {
  const sign = mover === 'white' ? 1 : -1;
  return Math.max(0, sign * (whiteWin(before) - whiteWin(after)));
}

export function cpLoss(before: Score, after: Score, mover: Color): number {
  return Math.max(0, forColor(clampedCp(before) - clampedCp(after), mover));
}

export interface ClassifyInput {
  drop: number;
  isBest: boolean;
  isBook: boolean;
  isForced: boolean;
}

export function classify({ drop, isBest, isBook, isForced }: ClassifyInput): MoveClass {
  if (isForced) return 'forced';
  if (isBook) return 'book';
  if (isBest) return 'best';
  if (drop >= THRESHOLDS.blunder) return 'blunder';
  if (drop >= THRESHOLDS.mistake) return 'mistake';
  if (drop >= THRESHOLDS.inaccuracy) return 'inaccuracy';
  return drop <= THRESHOLDS.excellent ? 'excellent' : 'good';
}

/** Accuracy of a single move from the win% it gave away (the curve Lichess publishes). */
export function moveAccuracy(drop: number): number {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669));
}

/** Mean of the arithmetic and harmonic means, so that single blunders weigh in. */
export function gameAccuracy(accuracies: number[]): number {
  if (!accuracies.length) return 100;
  const mean = accuracies.reduce((a, b) => a + b, 0) / accuracies.length;
  const harmonic = accuracies.length / accuracies.reduce((a, b) => a + 1 / Math.max(b, 1), 0);
  return (mean + harmonic) / 2;
}

export function formatScore(score: Score): string {
  if (score.mate !== undefined) {
    if (score.mate === 0) return (score.cp ?? 0) > 0 ? '1-0' : '0-1';
    return `${score.mate > 0 ? '+' : '-'}M${Math.abs(score.mate)}`;
  }
  const pawns = (score.cp ?? 0) / 100;
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(2)}`;
}
