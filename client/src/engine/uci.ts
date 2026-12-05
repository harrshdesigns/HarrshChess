import type { Score } from '../../../shared/eval';

export interface EngineTransport {
  postMessage(command: string): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  terminate(): void;
}

export interface Line {
  multipv: number;
  depth: number;
  /** From White's point of view. */
  score: Score;
  pv: string[];
  nodes: number;
  nps: number;
}

export interface SearchRequest {
  fen: string;
  /** UCI moves played from `fen` (lets the engine see repetitions). */
  moves?: string[];
  depth?: number;
  movetime?: number;
  infinite?: boolean;
  multipv?: number;
  chess960?: boolean;
  /** Extra UCI options, e.g. Skill Level. */
  options?: Record<string, string | number | boolean>;
}

export interface SearchResult {
  bestmove: string | null;
  lines: Line[];
}

export function parseInfo(line: string, blackToMove: boolean): Line | null {
  if (!line.startsWith('info ') || !line.includes(' pv ')) return null;
  const words = line.split(/\s+/);
  const after = (key: string) => {
    const i = words.indexOf(key);
    return i < 0 ? undefined : Number(words[i + 1]);
  };
  const scoreAt = words.indexOf('score');
  if (scoreAt < 0 || words.includes('lowerbound') || words.includes('upperbound')) return null;
  const sign = blackToMove ? -1 : 1;
  const value = Number(words[scoreAt + 2]) * sign;
  const score: Score = words[scoreAt + 1] === 'mate' ? { mate: value } : { cp: value };
  return {
    multipv: after('multipv') ?? 1,
    depth: after('depth') ?? 0,
    score,
    pv: words.slice(words.indexOf('pv') + 1),
    nodes: after('nodes') ?? 0,
    nps: after('nps') ?? 0,
  };
}

/**
 * Serialises everything sent to one engine. A new search stops the running one and waits for its
 * `bestmove` before starting, so output from an old position can never be taken for the new one.
 */
export class UciEngine {
  private handler: ((line: string) => void) | null = null;
  private tail: Promise<unknown>;
  private latest = 0;
  private searching = false;
  private options = new Map<string, string>();
  private fail: ((error: Error) => void) | null = null;
  private dead: Error | null = null;
  readonly ready: Promise<void>;

  constructor(private transport: EngineTransport, initial: Record<string, string | number | boolean> = {}) {
    transport.onmessage = event => {
      for (const line of String(event.data).split('\n')) this.handler?.(line.trim());
    };
    transport.onerror = () => this.kill(new Error('The engine could not be loaded'));
    this.ready = this.command('uci', 'uciok').then(async () => {
      for (const [name, value] of Object.entries(initial)) transport.postMessage(`setoption name ${name} value ${value}`);
      await this.command('isready', 'readyok');
    });
    this.tail = this.ready.catch(() => {});
  }

  /** Sends a command and resolves when a line equal to `reply` arrives. */
  private command(text: string, reply: string): Promise<void> {
    return this.exchange(text, (line, done) => line === reply && done(undefined));
  }

  private exchange<T>(text: string, onLine: (line: string, done: (value: T) => void) => void): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (this.dead) return reject(this.dead);
      this.fail = reject;
      this.handler = line =>
        onLine(line, value => {
          this.handler = null;
          this.fail = null;
          resolve(value);
        });
      this.transport.postMessage(text);
    });
  }

  stop(): void {
    this.latest++;
    if (this.searching) this.transport.postMessage('stop');
  }

  /**
   * Cancels whatever is running and searches. Resolves with null if a newer request replaced this one
   * before it started. `onInfo` is only called while this request is still the newest.
   */
  analyse(request: SearchRequest, onInfo?: (lines: Line[]) => void): Promise<SearchResult | null> {
    this.stop();
    const id = this.latest;
    const run = this.tail.then(async () => {
      if (id !== this.latest) return null;
      await this.ready;
      await this.configure({ MultiPV: request.multipv ?? 1, UCI_Chess960: request.chess960 ?? false, ...request.options });
      if (id !== this.latest) return null;
      return this.search(request, id, onInfo);
    });
    this.tail = run.catch(() => {});
    return run;
  }

  private async configure(options: Record<string, string | number | boolean>): Promise<void> {
    let changed = false;
    for (const [name, value] of Object.entries(options)) {
      if (this.options.get(name) === String(value)) continue;
      this.options.set(name, String(value));
      this.transport.postMessage(`setoption name ${name} value ${value}`);
      changed = true;
    }
    if (changed) await this.command('isready', 'readyok');
  }

  private async search(request: SearchRequest, id: number, onInfo?: (lines: Line[]) => void): Promise<SearchResult> {
    const moves = request.moves?.length ? ` moves ${request.moves.join(' ')}` : '';
    this.transport.postMessage(`position fen ${request.fen}${moves}`);
    // Whose turn it is after the moves decides the sign of the score.
    const blackToMove = (request.fen.split(' ')[1] === 'b') !== ((request.moves?.length ?? 0) % 2 === 1);
    const go = request.infinite ? 'go infinite' : request.movetime ? `go movetime ${request.movetime}` : `go depth ${request.depth ?? 16}`;
    const lines: Line[] = [];
    this.searching = true;
    try {
      return await this.exchange<SearchResult>(go, (text, done) => {
        if (text.startsWith('bestmove')) {
          const best = text.split(/\s+/)[1];
          done({ bestmove: best && best !== '(none)' ? best : null, lines: lines.filter(Boolean) });
          return;
        }
        const line = parseInfo(text, blackToMove);
        if (!line) return;
        lines[line.multipv - 1] = line;
        if (id === this.latest) onInfo?.(lines.filter(Boolean));
      });
    } finally {
      this.searching = false;
    }
  }

  private kill(error: Error) {
    this.dead = error;
    this.fail?.(error);
    this.fail = null;
    this.handler = null;
  }

  destroy(): void {
    this.latest++;
    this.kill(new Error('Engine stopped'));
    this.transport.terminate();
  }
}
