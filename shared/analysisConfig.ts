/** All move-classification thresholds, in win-percentage points lost by the mover. */
export const THRESHOLDS = {
  inaccuracy: 5,
  mistake: 10,
  blunder: 15,
  /** At or below this loss a non-best move is "excellent"; otherwise (below inaccuracy) "good". */
  excellent: 2,
};

/** Centipawns are clamped to this before averaging centipawn loss. */
export const CP_CAP = 1000;

export const CLASS_INFO = {
  book: { label: 'Book', glyph: '📖', color: '#a88865' },
  forced: { label: 'Forced', glyph: '□', color: '#8a8f98' },
  best: { label: 'Best', glyph: '★', color: '#3fae5a' },
  excellent: { label: 'Excellent', glyph: '✓', color: '#6cbf6c' },
  good: { label: 'Good', glyph: '•', color: '#93b37c' },
  inaccuracy: { label: 'Inaccuracy', glyph: '?!', color: '#e0b028' },
  mistake: { label: 'Mistake', glyph: '?', color: '#e8812c' },
  blunder: { label: 'Blunder', glyph: '??', color: '#d9433b' },
} as const;

export type MoveClass = keyof typeof CLASS_INFO;
