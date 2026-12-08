import type { Color } from 'chessops/types';
import { opposite } from 'chessops/util';
import {
  completeMove, delayLeft, holdClock, isFlagged, newClock, remainingAt, resumeClock, startTurn, stopClock,
  type ClockState,
} from '../shared/clock';
import { Game, type GameResult } from '../shared/game';
import { type Title,
  type ChatLine, type GameAction, type OpenRoom, type Presence, type Role, type RoomOptions, type RoomState, type ServerMessage,
} from '../shared/protocol';
import { createPosition, initialFen } from '../shared/variants';

export const EXTRA_TIME_MS = 15_000;
const RESTART_GRACE_MS = 30_000;
const CHAT_KEEP = 100;
const COLORS: Color[] = ['white', 'black'];

export interface Connection {
  id: string;
  ip: string;
  token: string;
  name: string;
  title?: Title;
  ping: number | null;
  chatTimes: number[];
  send(message: ServerMessage): void;
}

interface Seat {
  token: string;
  name: string;
  title?: Title;
  score: number;
  /** Unused disconnect grace for this game, ms. */
  grace: number;
  ip: string;
}

export interface RoomData {
  code: string;
  createdAt: number;
  touchedAt: number;
  options: RoomOptions;
  players: Record<Color, Seat | null>;
  status: 'waiting' | 'playing' | 'over';
  gameNumber: number;
  initialFen: string;
  moves: { uci: string; clock?: number }[];
  result: GameResult | null;
  clock: ClockState | null;
  /** clocks[n] = clock as it stood before ply n, used by takebacks. */
  clocks: ClockState[];
  holdStart: number | null;
  /** Both players left an unfinished game; clocks stay frozen until both are back. */
  adjourned?: boolean;
  offers: RoomState['offers'];
  chat: ChatLine[];
  savedGameId: string | null;
  savedAt: number;
}

export interface FinishedGame {
  room: RoomData;
  game: Game;
}

// Web Crypto: this file also runs in the browser, where it hosts online games.
export const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(18)))).replace(/\+/g, '-').replace(/\//g, '_');

export class Room {
  connections = new Set<Connection>();
  game: Game;
  /** Set whenever persisted data changed. */
  dirty = true;

  constructor(
    public data: RoomData,
    private now: () => number,
    private onFinish: (finished: FinishedGame) => string | null,
  ) {
    this.game = Game.replay(data.options.variant, data.initialFen, data.moves);
  }

  static create(code: string, options: RoomOptions, now: () => number, onFinish: (f: FinishedGame) => string | null): Room {
    const fen = startingFen(options);
    const t = now();
    return new Room(
      {
        code, createdAt: t, touchedAt: t, options,
        players: { white: null, black: null },
        status: 'waiting', gameNumber: 1, initialFen: fen, moves: [], result: null,
        clock: newClock(options.timeControl), clocks: [], holdStart: null,
        offers: { draw: null, takeback: null, rematch: [] },
        chat: [], savedGameId: null, savedAt: t,
      },
      now,
      onFinish,
    );
  }

  /** Reload after a server restart: the clock stays frozen until a player is back. */
  static restore(data: RoomData, now: () => number, onFinish: (f: FinishedGame) => string | null): Room {
    if (data.clock) holdClock(data.clock, data.savedAt);
    data.holdStart = null;
    data.adjourned = data.status === 'playing' && data.moves.length > 0;
    data.touchedAt = now();
    for (const c of COLORS) {
      const seat = data.players[c];
      if (seat) seat.grace = Math.max(seat.grace, RESTART_GRACE_MS);
    }
    return new Room(data, now, onFinish);
  }

  serialize(): RoomData {
    this.data.savedAt = this.now();
    return this.data;
  }

  colorOf(token: string): Color | null {
    return COLORS.find(c => this.data.players[c]?.token === token) ?? null;
  }

  roleOf(conn: Connection): Role {
    return this.colorOf(conn.token) ?? 'spectator';
  }

  /** A seat whose player is away, claimed again by name (for a browser that lost its token). */
  private awaySeat(name: string): Color | null {
    if (this.data.status !== 'playing' || !name) return null;
    const wanted = name.toLowerCase();
    return COLORS.find(c => !this.isConnected(c) && this.data.players[c]?.name.toLowerCase() === wanted) ?? null;
  }

  private isConnected(color: Color): boolean {
    const token = this.data.players[color]?.token;
    return !!token && [...this.connections].some(c => c.token === token);
  }

  /**
   * Seats or re-seats a connection. A known token gets its seat back, replacing any stale connection.
   */
  join(conn: Connection, token: string | undefined, spectate: boolean, preferred?: Color): Role {
    let known = token ? this.colorOf(token) : null;
    if (!known && !spectate) {
      known = this.awaySeat(conn.name);
      if (known) {
        token = newToken();
        this.data.players[known]!.token = token;
        this.system(`${this.data.players[known]!.name} is back`);
      }
    }
    if (known) {
      conn.token = token!;
      for (const other of this.connections) {
        if (other.token === token) {
          this.connections.delete(other);
          other.send({ t: 'replaced' });
        }
      }
      const seat = this.data.players[known]!;
      conn.name = seat.name;
      seat.ip = conn.ip;
    } else {
      conn.token = token && token.length >= 16 ? token : newToken();
      const free = preferred && !this.data.players[preferred] ? preferred : COLORS.find(c => !this.data.players[c]);
      if (!spectate && free && this.data.status === 'waiting') {
        const other = this.data.players[opposite(free)];
        let name = conn.name || (free === 'white' ? 'White' : 'Black');
        if (other?.name === name) name = `${name} (2)`;
        conn.name = name;
        this.data.players[free] = { token: conn.token, name, title: conn.title, score: 0, grace: this.data.options.graceSec * 1000, ip: conn.ip };
        this.system(`${name} joined as ${free}`);
      } else {
        conn.name ||= 'Spectator';
      }
    }
    this.connections.add(conn);
    if (this.data.status === 'waiting' && this.data.players.white && this.data.players.black) {
      this.data.status = 'playing';
      this.system('Game started');
    }
    if (this.colorOf(conn.token)) this.syncHold();
    this.changed();
    return this.roleOf(conn);
  }

  leave(conn: Connection): void {
    if (!this.connections.delete(conn)) return;
    this.data.touchedAt = this.now();
    if (this.colorOf(conn.token)) this.syncHold();
    this.changed();
  }

  /** Re-evaluates the disconnect grace hold for the side whose clock is running. */
  private syncHold(): void {
    const { clock, status, players, moves } = this.data;
    if (status !== 'playing') return;
    const white = this.isConnected('white');
    const black = this.isConnected('black');
    if (!white && !black && moves.length) this.data.adjourned = true;
    if (white && black) this.data.adjourned = false;
    if (!clock || !clock.running) return;
    const now = this.now();
    if (this.data.holdStart !== null) {
      const seat = players[clock.running]!;
      seat.grace = Math.max(0, seat.grace - (now - this.data.holdStart));
      this.data.holdStart = null;
    }
    if (this.data.adjourned) return holdClock(clock, now);
    resumeClock(clock, now);
    const grace = players[clock.running]!.grace;
    if (!this.isConnected(clock.running) && grace > 0) {
      holdClock(clock, now, now + grace);
      this.data.holdStart = now;
    }
  }

  /** Returns false when the move is not allowed. */
  move(conn: Connection, uci: string, ply: number): boolean {
    const color = this.colorOf(conn.token);
    const d = this.data;
    if (!color || d.status !== 'playing' || this.game.turn !== color || ply !== this.game.moves.length) return false;
    if (this.tick()) return false;
    const now = this.now();
    const tc = d.options.timeControl;
    const before = d.clock ? structuredClone(d.clock) : null;
    if (!this.game.play(uci)) return false;
    if (d.clock) {
      d.clocks[ply] = before!;
      completeMove(d.clock, tc, color, now);
      stopClock(d.clock, tc, now);
      d.holdStart = null;
      this.game.moves[ply]!.clock = d.clock.remaining[color];
    }
    const record = this.game.moves[ply]!;
    d.moves.push(record.clock === undefined ? { uci: record.uci } : { uci: record.uci, clock: record.clock });
    // Making a move declines the opponent's draw offer and cancels any takeback request.
    if (d.offers.draw && d.offers.draw !== color) d.offers.draw = null;
    d.offers.takeback = null;
    const result = this.game.autoResult();
    if (result) this.finish(result);
    else if (d.clock && d.moves.length >= 2) {
      // The clocks start once both sides have made their first move.
      startTurn(d.clock, this.game.turn, now);
      this.syncHold();
    }
    this.changed();
    return true;
  }

  /** Flag fall check. Returns true if the game just ended. */
  tick(): boolean {
    const { clock, status, options } = this.data;
    if (status !== 'playing' || !clock?.running || !isFlagged(clock, options.timeControl, this.now())) return false;
    this.finish(this.game.flagResult(clock.running));
    this.changed();
    return true;
  }

  action(conn: Connection, action: GameAction): boolean {
    if (this.tick()) return false;
    const color = this.colorOf(conn.token);
    if (!color) return false;
    const other = opposite(color);
    const d = this.data;
    const playing = d.status === 'playing';
    const plies = this.game.moves.length;
    const name = d.players[color]!.name;
    switch (action) {
      case 'resign':
        if (!playing) return false;
        this.finish({ winner: other, reason: 'resign' });
        break;
      case 'abort':
        if (!playing || plies >= 2) return false;
        this.system(`${name} aborted the game`);
        this.finish({ winner: null, reason: 'aborted' });
        break;
      case 'offerDraw':
        if (!playing || d.offers.draw === color) return false;
        if (d.offers.draw === other) this.finish({ winner: null, reason: 'agreement' });
        else {
          d.offers.draw = color;
          this.system(`${name} offers a draw`);
        }
        break;
      case 'acceptDraw':
        if (!playing || d.offers.draw !== other) return false;
        this.finish({ winner: null, reason: 'agreement' });
        break;
      case 'declineDraw':
        if (!d.offers.draw) return false;
        d.offers.draw = null;
        this.system(`Draw offer ${d.offers.draw === color ? 'withdrawn' : 'declined'}`);
        break;
      case 'claimDraw': {
        const claim = this.game.claimable();
        if (!playing || !claim || this.game.turn !== color) return false;
        this.finish({ winner: null, reason: claim });
        break;
      }
      case 'requestTakeback':
        // The requester needs a move of their own to take back.
        if (!playing || d.offers.takeback || plies < (this.game.turn === color ? 2 : 1)) return false;
        d.offers.takeback = color;
        this.system(`${name} asks to take back a move`);
        break;
      case 'acceptTakeback':
        if (!playing || d.offers.takeback !== other) return false;
        this.takeback(other);
        break;
      case 'declineTakeback':
        if (!d.offers.takeback) return false;
        d.offers.takeback = null;
        this.system('Takeback declined');
        break;
      case 'addTime':
        if (!playing || !d.clock) return false;
        d.clock.remaining[other] += EXTRA_TIME_MS;
        this.system(`${name} gave ${d.players[other]!.name} ${EXTRA_TIME_MS / 1000} seconds`);
        break;
      case 'rematch':
        if (d.status !== 'over' || d.offers.rematch.includes(color)) return false;
        d.offers.rematch.push(color);
        if (d.offers.rematch.length === 2) this.rematch();
        else this.system(`${name} wants a rematch`);
        break;
      case 'declineRematch':
        if (!d.offers.rematch.length) return false;
        d.offers.rematch = [];
        this.system('Rematch declined');
        break;
    }
    this.changed();
    return true;
  }

  private takeback(requester: Color): void {
    const d = this.data;
    const count = this.game.turn === requester ? 2 : 1;
    this.game.undo(count);
    d.moves.length = this.game.moves.length;
    d.offers.takeback = null;
    d.offers.draw = null;
    if (d.clock) {
      const saved = d.clocks[d.moves.length];
      if (saved) d.clock = structuredClone(saved);
      d.clocks.length = d.moves.length;
      d.holdStart = null;
      stopClock(d.clock, d.options.timeControl, this.now());
      if (saved) d.clock.remaining = { ...saved.remaining };
      if (d.moves.length >= 2) {
        startTurn(d.clock, this.game.turn, this.now());
        this.syncHold();
      }
    }
    this.system('Move taken back');
  }

  private finish(result: GameResult): void {
    const d = this.data;
    if (d.clock) stopClock(d.clock, d.options.timeControl, this.now());
    d.holdStart = null;
    d.status = 'over';
    d.result = result;
    d.offers = { draw: null, takeback: null, rematch: [] };
    if (result.reason !== 'aborted') {
      if (result.winner) d.players[result.winner]!.score += 1;
      else for (const c of COLORS) d.players[c]!.score += 0.5;
      if (d.moves.length) d.savedGameId = this.onFinish({ room: d, game: this.game });
    }
  }

  private rematch(): void {
    const d = this.data;
    d.players = { white: d.players.black, black: d.players.white };
    for (const c of COLORS) d.players[c]!.grace = d.options.graceSec * 1000;
    d.initialFen = startingFen(d.options);
    this.game = new Game(d.options.variant, d.initialFen);
    d.moves = [];
    d.clocks = [];
    d.result = null;
    d.savedGameId = null;
    d.clock = newClock(d.options.timeControl);
    d.status = 'playing';
    d.adjourned = false;
    d.gameNumber++;
    d.offers = { draw: null, takeback: null, rematch: [] };
    this.system('Rematch started, colours swapped');
  }

  chat(conn: Connection, text: string): boolean {
    const now = this.now();
    conn.chatTimes = conn.chatTimes.filter(t => now - t < 5000);
    // eslint-disable-next-line no-control-regex
    const clean = text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
    if (!clean || conn.chatTimes.length >= 5) return false;
    conn.chatTimes.push(now);
    this.push({ from: conn.name, role: this.roleOf(conn), text: clean, at: now });
    this.changed();
    return true;
  }

  private system(text: string): void {
    this.push({ from: '', role: 'system', text, at: this.now() });
  }

  private push(line: ChatLine): void {
    this.data.chat.push(line);
    if (this.data.chat.length > CHAT_KEEP) this.data.chat.splice(0, this.data.chat.length - CHAT_KEEP);
  }

  state(): RoomState {
    const d = this.data;
    const now = this.now();
    const tc = d.options.timeControl;
    const seat = (c: Color) => (d.players[c] ? { name: d.players[c]!.name, title: d.players[c]!.title, score: d.players[c]!.score } : null);
    return {
      code: d.code,
      options: d.options,
      status: d.status,
      players: { white: seat('white'), black: seat('black') },
      gameNumber: d.gameNumber,
      initialFen: d.initialFen,
      moves: this.game.moves,
      result: d.result,
      clock: d.clock && {
        white: remainingAt(d.clock, tc, 'white', now),
        black: remainingAt(d.clock, tc, 'black', now),
        running: d.clock.running,
        delay: delayLeft(d.clock, tc, now),
        // ms until a held clock starts ticking again; -1 = frozen
        hold: d.clock.since === null ? -1 : d.clock.since > now ? d.clock.since - now : null,
      },
      offers: d.offers,
      claim: d.status === 'playing' ? this.game.claimable() : null,
      chat: d.chat,
      fairPlay: d.status === 'playing',
      adjourned: d.status === 'playing' && !!d.adjourned,
      savedGameId: d.savedGameId,
    };
  }

  summary(token: string | undefined): OpenRoom {
    const d = this.data;
    return {
      code: d.code, variant: d.options.variant, timeControl: d.options.timeControl,
      status: d.status === 'waiting' ? 'waiting' : 'playing',
      white: d.players.white?.name ?? null, black: d.players.black?.name ?? null,
      you: token ? this.colorOf(token) : null,
      plies: d.moves.length, touchedAt: d.touchedAt, connected: this.connections.size,
    };
  }

  presence(): Presence {
    const of = (c: Color) => {
      const seat = this.data.players[c];
      const conn = seat && [...this.connections].find(x => x.token === seat.token);
      const used = this.data.holdStart !== null && this.data.clock?.running === c ? this.now() - this.data.holdStart : 0;
      return { connected: !!conn, ping: conn?.ping ?? null, grace: Math.max(0, (seat?.grace ?? 0) - used) };
    };
    return {
      players: { white: of('white'), black: of('black') },
      spectators: [...this.connections].filter(c => !this.colorOf(c.token)).length,
    };
  }

  private changed(): void {
    this.dirty = true;
    this.data.touchedAt = this.now();
    this.broadcast();
  }

  broadcast(): void {
    const state = this.state();
    const presence = this.presence();
    for (const conn of this.connections) {
      conn.send({ t: 'state', state, role: this.roleOf(conn) });
      conn.send({ t: 'presence', presence });
    }
  }
}

function startingFen(options: RoomOptions): string {
  return options.startFen ?? initialFen(options.variant, options.chess960);
}

/** Rejects options whose custom start position is illegal or already finished. */
export function checkOptions(options: RoomOptions): string | null {
  if (!options.startFen) return null;
  try {
    const pos = createPosition(options.variant, options.startFen);
    return pos.isEnd() ? 'That position is already finished' : null;
  } catch (e) {
    return (e as Error).message;
  }
}
