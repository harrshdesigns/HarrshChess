import { useEffect, useState } from 'react';
import { useAssistLocked } from './api';

import type { Book } from '../../../shared/practice';

let book: Promise<Book | null> | null = null;

export function loadOpenings(): Promise<Book | null> {
  book ??= fetch('/data/openings.json')
    .then(r => (r.ok ? (r.json() as Promise<Book>) : null))
    .catch(() => null)
    .then(result => {
      if (!result) book = null; // refused during a live game: try again later
      return result;
    });
  return book;
}

export const epdOf = (fen: string) => fen.split(' ').slice(0, 4).join(' ');

/** Name of the deepest known opening position along a line of FENs. */
export function openingOf(openings: Book, fens: string[]): string | null {
  for (let i = fens.length - 1; i >= 0; i--) {
    const entry = openings[epdOf(fens[i]!)];
    if (entry) return entry.replace('|', ' · ');
  }
  return null;
}

export function useOpening(fens: string[], enabled: boolean): string | null {
  const locked = useAssistLocked();
  const [openings, setOpenings] = useState<Book | null>(null);
  const active = enabled && !locked;
  useEffect(() => {
    if (active && !openings) void loadOpenings().then(setOpenings);
  }, [active, openings, fens.length]);
  return active && openings ? openingOf(openings, fens) : null;
}
