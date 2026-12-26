/** The address of a PC on the home network, or null. Only private addresses are accepted. */
export function lanUrl(typed: string): string | null {
  const match = /^(?:http:\/\/)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?\/?$/.exec(typed.trim());
  if (!match) return null;
  const [a, b, c, d] = match.slice(1, 5).map(Number) as [number, number, number, number];
  const local = a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 169 && b === 254);
  const port = Number(match[5] ?? 3000);
  return local && [c, d].every(n => n <= 255) && b <= 255 && port > 0 && port < 65536 ? `http://${a}.${b}.${c}.${d}:${port}` : null;
}
