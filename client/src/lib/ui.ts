import { useEffect, useRef } from 'react';

/** The second PC is on plain HTTP, where navigator.clipboard does not exist. */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the old way
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  return ok;
}

export function download(filename: string, content: Blob | string) {
  // The Android app has no browser downloads, so it saves the file itself.
  const app = (window as { LanChessApp?: { save(name: string, type: string, base64: string): void } }).LanChessApp;
  if (app) {
    const blob = typeof content === 'string' ? new Blob([content], { type: 'application/x-chess-pgn' }) : content;
    const reader = new FileReader();
    reader.onload = () => app.save(filename, blob.type, String(reader.result).split(',')[1] ?? '');
    reader.readAsDataURL(blob);
    return;
  }
  const url = URL.createObjectURL(typeof content === 'string' ? new Blob([content], { type: 'text/plain' }) : content);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen?.();
}

/** Keyboard shortcuts (arrows move through a game, `f` flips the board). Ignored while typing. */
export function useKeys(handlers: Partial<Record<string, () => void>>) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      const handler = ref.current[e.key];
      if (handler) {
        e.preventDefault();
        handler();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function navigate(path: string) {
  location.hash = path;
}
