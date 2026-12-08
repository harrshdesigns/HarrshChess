import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, Presence, Role, RoomOptions, RoomState, ServerMessage } from '../../../shared/protocol';
import { cardOf } from './profiles';
import { onlineTokenKey, openChannel, type Channel } from './online';
import { readLocal, writeLocal } from './store';

const SILENCE_MS = 7000;
/** Connecting across the internet takes longer. */
const ONLINE_SILENCE_MS = 15_000;

const TOKEN_PREFIX = 'lanchess:token:';
const tokenKey = (code: string) => TOKEN_PREFIX + code;

/** Every seat token this browser holds, by room code. */
export function savedTokens(): Record<string, string> {
  const codes = Object.keys(localStorage).filter(k => k.startsWith(TOKEN_PREFIX)).slice(-200);
  return Object.fromEntries(codes.map(k => [k.slice(TOKEN_PREFIX.length), readLocal(k, '')]));
}
const socketUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;

/** Creates a room and stores the creator's seat token. Resolves with the room code. */
export function createRoom(name: string, options: RoomOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(socketUrl());
    const timer = setTimeout(() => finish(new Error('The server did not answer')), 8000);
    const finish = (result: string | Error) => {
      clearTimeout(timer);
      socket.close();
      if (typeof result === 'string') resolve(result);
      else reject(result);
    };
    socket.onopen = () => socket.send(JSON.stringify({ t: 'create', name, title: cardOf(name).title, options } satisfies ClientMessage));
    socket.onerror = () => finish(new Error('Cannot reach the server'));
    socket.onmessage = event => {
      const message = JSON.parse(event.data) as ServerMessage;
      if (message.t === 'joined') {
        writeLocal(tokenKey(message.code), message.token);
        finish(message.code);
      } else if (message.t === 'error') finish(new Error(message.message));
    };
  });
}

export interface RoomConnection {
  state: RoomState | null;
  /** performance.now() when `state` arrived, for ticking the clocks. */
  receivedAt: number;
  role: Role;
  presence: Presence | null;
  online: boolean;
  /** Set when the room cannot be used any more. */
  fatal: string | null;
  notice: string | null;
  /** Bumps whenever the server rejects something, so the board can snap back. */
  rejected: number;
  send: (message: ClientMessage) => void;
}

/** Keeps a socket to a room alive: reconnects after refresh, cable pull or sleep and reclaims the seat. */
export function useRoom(code: string, name: string, spectate: boolean, remote: boolean): RoomConnection {
  const [snapshot, setSnapshot] = useState<{ state: RoomState; role: Role; at: number } | null>(null);
  const [presence, setPresence] = useState<Presence | null>(null);
  const [online, setOnline] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rejected, setRejected] = useState(0);
  const socket = useRef<Channel | null>(null);
  const keyOfToken = remote ? onlineTokenKey(code) : tokenKey(code);

  useEffect(() => {
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let lastHeard = Date.now();

    const connect = () => {
      clearTimeout(retry);
      if (stopped) return;
      const ws = remote ? openChannel(code) : (new WebSocket(socketUrl()) as unknown as Channel);
      socket.current = ws;
      lastHeard = Date.now();
      ws.onopen = () => {
        const token = readLocal<string | undefined>(keyOfToken, undefined);
        ws.send(JSON.stringify({ t: 'join', code, name, title: cardOf(name).title, token, spectate } satisfies ClientMessage));
      };
      ws.onmessage = event => {
        if (socket.current !== ws) return;
        lastHeard = Date.now();
        const message = JSON.parse(event.data) as ServerMessage;
        if (message.t === 'joined') {
          writeLocal(keyOfToken, message.token);
          setOnline(true);
          setNotice(null);
        } else if (message.t === 'state') setSnapshot({ state: message.state, role: message.role, at: performance.now() });
        else if (message.t === 'presence') setPresence(message.presence);
        else if (message.t === 'replaced') {
          stopped = true;
          setFatal('This seat was opened in another tab or window.');
          ws.close();
        } else if (message.code === 'no-room' || message.code === 'rate-limited') {
          stopped = true;
          setFatal(message.message);
          ws.close();
        } else {
          setNotice(message.message);
          setRejected(n => n + 1);
          setTimeout(() => setNotice(null), 3000);
        }
      };
      ws.onclose = () => {
        if (socket.current !== ws) return;
        setOnline(false);
        if (!stopped) retry = setTimeout(connect, remote ? 3000 : 1000);
      };
    };

    // A pulled cable does not close the socket by itself, so watch for silence.
    const watchdog = setInterval(() => {
      if (!stopped && Date.now() - lastHeard > (remote && socket.current?.readyState !== WebSocket.OPEN ? ONLINE_SILENCE_MS : SILENCE_MS)) {
        const dead = socket.current;
        socket.current = null;
        dead?.close();
        setOnline(false);
        connect();
      }
    }, 1000);

    connect();
    return () => {
      stopped = true;
      clearInterval(watchdog);
      clearTimeout(retry);
      const ws = socket.current;
      socket.current = null;
      ws?.close();
    };
  }, [code, remote]);

  const send = useCallback((message: ClientMessage) => {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(message));
  }, []);

  return {
    state: snapshot?.state ?? null,
    receivedAt: snapshot?.at ?? 0,
    role: snapshot?.role ?? 'spectator',
    presence, online, fatal, notice, rejected, send,
  };
}
