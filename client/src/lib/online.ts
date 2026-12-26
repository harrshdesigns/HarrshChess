// Online games. The device that created the room runs the same room server the LAN version runs;
// the other players reach it through an encrypted public relay (see relay.ts), on any network.
import { Manager, type RoomStore } from '../../../server/manager';
import { Room, type Connection, type RoomData } from '../../../server/room';
import { cleanName, parseClientMessage, type OpenRoom, type RoomOptions, type ServerMessage } from '../../../shared/protocol';
import { holdAwake } from './notify';
import { cardOf } from './profiles';
import { claim, dial, listen, type Link } from './relay';
import { readLocal, writeLocal } from './store';

const ROOM_PREFIX = 'lanchess:online-room:';
export const onlineTokenKey = (code: string) => `lanchess:online-token:${code}`;

/** The creator's own seat. Only this address may create rooms. */
const LOCAL = 'local';
const PING = 'ping';
const PING_MS = 2000;
const DEAD_MS = 15_000;
const MAX_MESSAGES = 60; // per 5 seconds
const KEEP_FINISHED_MS = 24 * 3600_000;

/** The part of WebSocket the room page uses. */
export interface Channel {
  readonly readyState: number;
  onopen: (() => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
  onclose: (() => void) | null;
  send(data: string): void;
  close(): void;
}

class Pipe implements Channel {
  readyState: number = WebSocket.CONNECTING;
  onopen: Channel['onopen'] = null;
  onmessage: Channel['onmessage'] = null;
  onclose: Channel['onclose'] = null;
  /** Filled in by whatever carries the messages. */
  transmit: (data: string) => void = () => {};
  dispose: () => void = () => {};

  get closed() {
    return this.readyState === WebSocket.CLOSED;
  }
  open() {
    if (this.closed) return;
    this.readyState = WebSocket.OPEN;
    this.onopen?.();
  }
  receive(data: string) {
    if (!this.closed) this.onmessage?.({ data });
  }
  send(data: string) {
    if (this.readyState === WebSocket.OPEN) this.transmit(data);
  }
  close() {
    if (this.closed) return;
    this.readyState = WebSocket.CLOSED;
    this.dispose();
    this.onclose?.();
  }
}

const store: RoomStore = {
  loadRooms: () => [],
  saveRoom: room => writeLocal(ROOM_PREFIX + room.code, room),
  deleteRoom: code => localStorage.removeItem(ROOM_PREFIX + code),
  // Each device keeps its own history; there is no shared one online.
  addGame: () => '',
};

const saved = (code: string) => readLocal<RoomData | null>(ROOM_PREFIX + code, null);

function connection(ip: string, send: (message: ServerMessage) => void): Connection {
  return { id: ip, ip, token: '', name: '', ping: null, chatTimes: [], send };
}

/** Creates a room hosted by this browser and returns its code. */
export function createOnlineRoom(name: string, options: RoomOptions): string {
  const manager = new Manager(store, ip => ip === LOCAL);
  let code = '';
  let problem = '';
  const conn = connection(LOCAL, m => {
    if (m.t === 'joined') {
      code = m.code;
      writeLocal(onlineTokenKey(m.code), m.token);
    } else if (m.t === 'error') problem = m.message;
  });
  manager.handle(conn, { t: 'create', name: cleanName(name), title: cardOf(name).title, options });
  manager.disconnect(conn);
  if (!code || !saved(code)) throw new Error(problem || 'This browser does not allow saving the room');
  return code;
}

interface Host {
  /** null when another tab or window of this browser is already serving the room. */
  manager: Promise<Manager | null>;
  stop: () => void;
}

/** Rooms this tab is serving. They keep running while the app is open, whatever page is shown. */
const hosts = new Map<string, Host>();

function startHost(code: string): Host {
  const existing = hosts.get(code);
  if (existing) return existing;
  const timers: ReturnType<typeof setInterval>[] = [];
  let waiting: { close: () => void } | null = null;
  let release = () => {};
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    timers.forEach(clearInterval);
    hosts.delete(code);
    waiting?.close();
    release();
    holdAwake(code, false);
  };
  const ready = claim(`room-${code}`).then(lock => {
    if (!lock || stopped) {
      lock?.();
      hosts.delete(code);
      return null;
    }
    release = lock;
    const manager = new Manager({ ...store, loadRooms: () => [saved(code)].filter(r => r !== null) }, ip => ip === LOCAL);
    timers.push(setInterval(() => manager.tick(), 200), setInterval(() => manager.heartbeat(), PING_MS));
    waiting = listen(code, { link: link => serve(manager, link) });
    // The other player has to be able to reach this device even while it shows another app.
    holdAwake(code, true);
    return manager;
  });
  const host: Host = { manager: ready, stop };
  hosts.set(code, host);
  return host;
}

// A reload or a closed tab says goodbye, so the other side reconnects at once instead of waiting.
globalThis.window?.addEventListener('pagehide', () => hosts.forEach(h => h.stop()));

/** One remote player or spectator, as the room server sees them. */
function serve(manager: Manager, link: Link) {
  const conn = connection(`peer:${link.id}`, m => link.send(JSON.stringify(m)));
  let heard = Date.now();
  let recent: number[] = [];
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    clearInterval(watch);
    manager.disconnect(conn);
    link.close();
  };
  const watch = setInterval(() => Date.now() - heard > DEAD_MS && end(), 1000);
  link.onmessage = data => {
    heard = Date.now();
    if (data === PING) return;
    recent = [...recent.filter(t => heard - t < 5000), heard];
    if (recent.length > MAX_MESSAGES) return end();
    deliver(manager, conn, data);
  };
  link.onclose = end;
}

function deliver(manager: Manager, conn: Connection, data: string) {
  const message = parseClientMessage(data);
  if (!message) return conn.send({ t: 'error', code: 'bad-message', message: 'Message not understood' });
  try {
    manager.handle(conn, message);
  } catch (e) {
    console.error(e);
  }
}

/** The creator's own connection to the room running in this tab. */
function joinOwn(manager: Manager, pipe: Pipe) {
  if (pipe.closed) return;
  // Text is produced at once (the state objects keep changing) and delivered a moment later, like a socket.
  const conn = connection(LOCAL, m => {
    const text = JSON.stringify(m);
    queueMicrotask(() => pipe.receive(text));
  });
  pipe.transmit = data => deliver(manager, conn, data);
  pipe.dispose = () => manager.disconnect(conn);
  pipe.open();
}

function joinRemote(code: string, pipe: Pipe) {
  if (pipe.closed) return;
  let beat: ReturnType<typeof setInterval> | undefined;
  const call = dial(code, {
    open: link => {
      pipe.transmit = data => link.send(data);
      link.onmessage = data => pipe.receive(data);
      link.onclose = () => pipe.close();
      beat = setInterval(() => link.send(PING), PING_MS);
      pipe.open();
    },
    failed: () => pipe.close(),
  });
  pipe.dispose = () => {
    clearInterval(beat);
    call.close();
  };
}

/** A connection to online room `code`: served by this tab if the room was created here, otherwise over the relay. */
export function openChannel(code: string): Channel {
  const pipe = new Pipe();
  if (!saved(code)) joinRemote(code, pipe);
  else {
    void startHost(code).manager.then(
      // Without a manager, another tab or window of this browser hosts the room: connect to that one.
      manager => (manager ? joinOwn(manager, pipe) : joinRemote(code, pipe)),
    );
  }
  return pipe;
}

/** Unfinished online games created on this device. */
export function hostedRooms(): OpenRoom[] {
  const codes = Object.keys(localStorage).filter(k => k.startsWith(ROOM_PREFIX)).map(k => k.slice(ROOM_PREFIX.length));
  const open: OpenRoom[] = [];
  for (const code of codes) {
    const data = saved(code);
    if (!data) continue;
    const age = Date.now() - data.touchedAt;
    if (age > KEEP_FINISHED_MS && (data.status !== 'playing' || !data.moves.length)) {
      localStorage.removeItem(ROOM_PREFIX + code);
      continue;
    }
    if (data.status === 'over') continue;
    try {
      const token = readLocal<string | undefined>(onlineTokenKey(code), undefined);
      open.push(new Room(data, Date.now, () => null).summary(token));
    } catch {
      // A room this version cannot read is left alone.
    }
  }
  return open.sort((a, b) => b.touchedAt - a.touchedAt);
}

export function discardHosted(code: string): void {
  hosts.get(code)?.stop();
  localStorage.removeItem(ROOM_PREFIX + code);
}
