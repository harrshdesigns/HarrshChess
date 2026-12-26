// Two devices on any two networks, talking through a public MQTT relay over a secure web socket.
// A direct (WebRTC) connection fails behind many mobile networks, so none is attempted.
// The room or friend code never leaves the device: the topic and the key are both derived from it, and
// everything sent is encrypted.

const BROKER = (import.meta.env?.VITE_RELAY as string | undefined) ?? 'wss://broker.emqx.io:8084/mqtt';
const KEEP_ALIVE_S = 30;
const RETRY_MS = 2000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const randomId = () => [...crypto.getRandomValues(new Uint8Array(9))].map(n => n.toString(16).padStart(2, '0')).join('');

/** One MQTT 3.1.1 packet. */
function packet(type: number, body: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let length = body.reduce((n, part) => n + part.length, 0);
  const head = [type];
  do {
    head.push((length % 128) | (length > 127 ? 128 : 0));
    length = Math.floor(length / 128);
  } while (length);
  const out = new Uint8Array(head.length + body.reduce((n, part) => n + part.length, 0));
  out.set(head);
  let at = head.length;
  for (const part of body) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
const word = (text: string) => {
  const bytes = encoder.encode(text);
  return [new Uint8Array([bytes.length >> 8, bytes.length & 255]), bytes];
};

/** A connection to the relay that subscribes to one topic and comes back by itself when it drops. */
function subscribe(topic: string, handlers: { up: () => void; down: () => void; message: (body: Uint8Array) => void }) {
  let socket: WebSocket | null = null;
  let closed = false;
  let beat: ReturnType<typeof setInterval> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let heard = 0;

  const drop = () => {
    clearInterval(beat);
    const old = socket;
    socket = null;
    if (!old) return;
    old.onclose = old.onmessage = old.onopen = null;
    old.close();
    handlers.down();
    if (!closed) retry = setTimeout(connect, RETRY_MS);
  };

  const connect = () => {
    clearTimeout(retry);
    if (closed || socket) return;
    const ws = new WebSocket(BROKER, 'mqtt');
    socket = ws;
    ws.binaryType = 'arraybuffer';
    heard = Date.now();
    let pending = new Uint8Array(0);
    ws.onopen = () => ws.send(packet(0x10, [...word('MQTT'), new Uint8Array([4, 2, 0, KEEP_ALIVE_S]), ...word(`lc${randomId()}`)]));
    ws.onclose = drop;
    ws.onmessage = event => {
      heard = Date.now();
      // Packets may be split or joined across frames.
      const data = new Uint8Array(event.data as ArrayBuffer);
      const all = new Uint8Array(pending.length + data.length);
      all.set(pending);
      all.set(data, pending.length);
      let at = 0;
      for (;;) {
        let length = 0;
        let i = at + 1;
        let shift = 1;
        while (i < all.length) {
          const byte = all[i++]!;
          length += (byte & 127) * shift;
          shift *= 128;
          if (byte < 128) {
            shift = 0;
            break;
          }
        }
        if (shift !== 0 || i + length > all.length) break;
        const type = all[at]! >> 4;
        const body = all.subarray(i, i + length);
        at = i + length;
        if (type === 2) ws.send(packet(0x82, [new Uint8Array([0, 1]), ...word(topic), new Uint8Array([0])]));
        else if (type === 9) handlers.up();
        else if (type === 3) handlers.message(body.slice(2 + (body[0]! << 8) + body[1]!));
      }
      pending = all.slice(at);
    };
    beat = setInterval(() => {
      // Nothing back for two rounds: the connection is dead even if it does not know it.
      if (Date.now() - heard > KEEP_ALIVE_S * 1000) drop();
      else if (ws.readyState === WebSocket.OPEN) ws.send(packet(0xc0, []));
    }, (KEEP_ALIVE_S * 1000) / 3);
  };

  // Phones freeze connections while the app is out of sight: start afresh on the way back.
  let hiddenAt = 0;
  const wake = () => {
    if (document.hidden) return void (hiddenAt = Date.now());
    if (hiddenAt && Date.now() - hiddenAt > 15_000) drop();
    hiddenAt = 0;
    connect();
  };
  document.addEventListener('visibilitychange', wake);
  globalThis.addEventListener('online', wake);
  connect();

  return {
    publish(to: string, body: Uint8Array) {
      if (socket?.readyState === WebSocket.OPEN) socket.send(packet(0x30, [...word(to), body]));
    },
    close() {
      closed = true;
      clearTimeout(retry);
      document.removeEventListener('visibilitychange', wake);
      globalThis.removeEventListener('online', wake);
      // Whatever was just sent still goes out before the socket closes.
      clearInterval(beat);
      if (socket) socket.onclose = socket.onmessage = socket.onopen = null;
      socket?.close();
      socket = null;
    },
  };
}

/** The topic and the key that belong to a code. Slow on purpose, so codes cannot be tried quickly. */
async function secrets(code: string) {
  if (!globalThis.crypto?.subtle) throw new Error('Online play needs the app or the https website');
  const base = await crypto.subtle.importKey('raw', encoder.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode('lanchess-relay-1'), iterations: 100_000 }, base, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const topic = `lanchess/1/${[...bits.slice(32)].map(n => n.toString(16).padStart(2, '0')).join('')}`;
  const seal = async (value: unknown) => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(value))));
    const out = new Uint8Array(12 + sealed.length);
    out.set(iv);
    out.set(sealed, 12);
    return out;
  };
  /** null for anything not sealed with this code's key. */
  const open = async (body: Uint8Array): Promise<Envelope | null> => {
    try {
      const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: body.slice(0, 12) }, key, body.slice(12));
      return JSON.parse(decoder.decode(plain)) as Envelope;
    } catch {
      return null;
    }
  };
  return { topic, seal, open };
}

interface Envelope {
  id: string;
  t: 'hello' | 'welcome' | 'data' | 'bye';
  d?: string;
}

export interface Link {
  readonly id: string;
  send(data: string): void;
  close(): void;
  onmessage: (data: string) => void;
  onclose: () => void;
}

/** Keeps messages in the order they were sent, although sealing and opening take time. */
function queue() {
  let last: Promise<unknown> = Promise.resolve();
  return (job: () => Promise<unknown>) => void (last = last.then(job).catch(e => console.warn(e)));
}

/** Waits under `code` and hands over a link for everyone who calls. */
export function listen(code: string, handlers: { link: (link: Link) => void; status?: (up: boolean) => void; failed?: (error: Error) => void }): { close: () => void } {
  let stopped = false;
  let relay: ReturnType<typeof subscribe> | null = null;
  const links = new Map<string, Link>();
  const out = queue();
  const inbound = queue();

  void secrets(code).then(({ topic, seal, open }) => {
    if (stopped) return;
    const send = (to: string, envelope: Envelope) => out(async () => relay?.publish(`${topic}/${to}`, await seal(envelope)));
    relay = subscribe(`${topic}/host`, {
      up: () => handlers.status?.(true),
      down: () => handlers.status?.(false),
      message: body =>
        inbound(async () => {
          const m = await open(body);
          if (!m || typeof m.id !== 'string' || !/^[0-9a-f]{18}$/.test(m.id)) return;
          let link = links.get(m.id);
          if (m.t === 'hello') {
            if (!link) {
              const id = m.id;
              const created: Link = {
                id,
                onmessage: () => {},
                onclose: () => {},
                send: data => links.has(id) && send(id, { id, t: 'data', d: data }),
                close: () => {
                  if (!links.delete(id)) return;
                  send(id, { id, t: 'bye' });
                  created.onclose();
                },
              };
              links.set(id, created);
              handlers.link(created);
            }
            send(m.id, { id: m.id, t: 'welcome' });
          } else if (m.t === 'bye') {
            if (link && links.delete(m.id)) link.onclose();
          } else if (m.t === 'data' && typeof m.d === 'string' && m.d.length <= 8192) link?.onmessage(m.d);
        }),
    });
  }, handlers.failed);

  return {
    close() {
      stopped = true;
      links.forEach(l => l.close());
      // Let the goodbyes leave first.
      out(async () => relay?.close());
    },
  };
}

/** Calls whoever is waiting under `code`, and keeps calling until they answer. */
export function dial(code: string, handlers: { open: (link: Link) => void; failed?: (error: Error) => void }): { close: () => void } {
  const id = randomId();
  let relay: ReturnType<typeof subscribe> | null = null;
  let calling: ReturnType<typeof setInterval> | undefined;
  let stopped = false;
  let bye = () => {};
  const out = queue();
  const inbound = queue();
  const link: Link = { id, onmessage: () => {}, onclose: () => {}, send: () => {}, close: () => stop(true) };
  let welcomed = false;
  const leave = () => stop(true);

  function stop(tell: boolean) {
    if (stopped) return;
    stopped = true;
    clearInterval(calling);
    globalThis.removeEventListener('pagehide', leave);
    if (tell) bye();
    out(async () => relay?.close());
    link.onclose();
  }

  void secrets(code).then(({ topic, seal, open }) => {
    if (stopped) return;
    const send = (envelope: Envelope) => out(async () => relay?.publish(`${topic}/host`, await seal(envelope)));
    link.send = data => !stopped && send({ id, t: 'data', d: data });
    bye = () => send({ id, t: 'bye' });
    const hello = () => !welcomed && send({ id, t: 'hello' });
    relay = subscribe(`${topic}/${id}`, {
      up: () => hello(),
      // Messages may have been lost while away: the caller starts a new link.
      down: () => welcomed && stop(false),
      message: body =>
        inbound(async () => {
          const m = await open(body);
          if (!m || m.id !== id || stopped) return;
          if (m.t === 'welcome' && !welcomed) {
            welcomed = true;
            clearInterval(calling);
            handlers.open(link);
          } else if (m.t === 'bye') stop(false);
          else if (m.t === 'data' && typeof m.d === 'string') link.onmessage(m.d);
        }),
    });
    calling = setInterval(hello, RETRY_MS);
  }, handlers.failed);

  globalThis.addEventListener('pagehide', leave);
  return { close: () => stop(true) };
}

/** Only one tab or window of this browser answers for a code. Resolves to null if another already does. */
export function claim(name: string): Promise<(() => void) | null> {
  if (!navigator.locks) return Promise.resolve(() => {});
  return new Promise(resolve => {
    void navigator.locks.request(`lanchess-${name}`, { ifAvailable: true }, lock => {
      if (!lock) return resolve(null);
      return new Promise<void>(release => resolve(release));
    });
  });
}
