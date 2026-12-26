// Moves said aloud, in words.
const PIECES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight' };

export function sanInWords(san: string): string {
  const mate = san.includes('#') ? ', checkmate' : san.includes('+') ? ', check' : '';
  const plain = san.replace(/[+#!?]/g, '');
  if (plain.startsWith('O-O')) return `castles ${plain === 'O-O-O' ? 'queen' : 'king'} side${mate}`;
  const [move = '', promotion] = plain.split('=');
  const words = move
    .split('')
    .map(c => PIECES[c] ?? (c === 'x' ? 'takes' : c === '@' ? 'dropped on' : c))
    .join(' ');
  return `${words}${promotion ? `, promotes to ${PIECES[promotion]}` : ''}${mate}`;
}

export function speak(san: string) {
  const text = sanInWords(san);
  // The Android web view has no speech of its own.
  const app = (globalThis as { LanChessApp?: { speak?(text: string): void } }).LanChessApp;
  if (app?.speak) return app.speak(text);
  if (!('speechSynthesis' in globalThis)) return;
  speechSynthesis.cancel();
  speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}
