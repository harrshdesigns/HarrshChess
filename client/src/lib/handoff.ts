// Passing a position or game from one page to another.
import type { VariantId } from '../../../shared/variants';
import type { PositionChoice } from '../components/Setup';
import { navigate } from './ui';

export interface AnalysisRequest {
  pgn?: string;
  gameId?: string;
  variant?: VariantId;
  fen?: string;
  /** Start the full game review straight away. */
  review?: boolean;
}

let analysis: AnalysisRequest | null = null;
let position: PositionChoice | null = null;

export function openAnalysis(request: AnalysisRequest) {
  analysis = request;
  navigate('/analysis');
}

export const takeAnalysisRequest = () => analysis;

export function openWithPosition(page: '/' | '/local' | '/computer', choice: PositionChoice) {
  position = choice;
  navigate(page);
}

export const takePosition = () => position ?? undefined;

/** Forget handed-over data once the pages that used it are left. */
export function clearHandoff(path: string) {
  if (path !== 'analysis') analysis = null;
  if (path !== '' && path !== 'local' && path !== 'computer') position = null;
}
