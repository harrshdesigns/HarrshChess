import { createServer, type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { parseClientMessage, type ServerMessage } from '../shared/protocol';
import { handleRequest, sameOrigin, type HttpContext } from './http';
import { Manager } from './manager';
import { isHostAddress, isTrustedHost, plainIp } from './net';
import type { Connection } from './room';
import { Store } from './store';

const PING_MS = 2000;
const DEAD_MS = 7000;
const MAX_MESSAGES = 60; // per 5 seconds

export interface AppOptions {
  dataDir: string;
  clientDir: string;
  engineFullDir: string;
}

export interface App {
  server: Server;
  manager: Manager;
  store: Store;
  listen(port: number, host?: string): Promise<number>;
  close(): Promise<void>;
}

export function createApp(options: AppOptions): App {
  const store = new Store(options.dataDir);
  const manager = new Manager(store, isHostAddress);
  let port = 0;
  const context: HttpContext = {
    clientDir: join(options.clientDir),
    engineFullDir: join(options.engineFullDir),
    store,
    manager,
    port: () => port,
  };
  const server = createServer((req, res) => void handleRequest(context, req, res));
  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 8 * 1024,
    verifyClient: ({ req }: { req: import('node:http').IncomingMessage }) => isTrustedHost(req.headers.host) && sameOrigin(req),
  });
  wss.on('error', () => {}); // listen errors are reported by the HTTP server

  const sockets = new Map<WebSocket, { conn: Connection; lastPong: number }>();
  wss.on('connection', (ws, req) => {
    const conn: Connection = {
      id: randomUUID(),
      ip: plainIp(req.socket.remoteAddress ?? ''),
      token: '',
      name: '',
      ping: null,
      chatTimes: [],
      send: (message: ServerMessage) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
      },
    };
    const entry = { conn, lastPong: Date.now() };
    sockets.set(ws, entry);
    let recent: number[] = [];
    ws.on('message', (data, isBinary) => {
      const now = Date.now();
      recent = recent.filter(t => now - t < 5000);
      recent.push(now);
      if (recent.length > MAX_MESSAGES) return ws.close(1008, 'Too many messages');
      const message = isBinary ? null : parseClientMessage(data.toString());
      if (!message) return conn.send({ t: 'error', code: 'bad-message', message: 'Message not understood' });
      try {
        manager.handle(conn, message);
      } catch (e) {
        console.error(e);
        conn.send({ t: 'error', code: 'not-allowed', message: 'Server error' });
      }
    });
    ws.on('pong', (payload: Buffer) => {
      entry.lastPong = Date.now();
      const sent = Number(payload.toString());
      if (sent) conn.ping = Math.max(0, entry.lastPong - sent);
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      sockets.delete(ws);
      manager.disconnect(conn);
    });
    ws.ping(String(Date.now()));
  });

  const timers = [
    setInterval(() => manager.tick(), 100),
    setInterval(() => {
      const now = Date.now();
      for (const [ws, entry] of sockets) {
        if (now - entry.lastPong > DEAD_MS) ws.terminate();
        else ws.ping(String(now));
      }
      manager.heartbeat();
    }, PING_MS),
    setInterval(() => manager.prune(), 600_000),
  ];

  return {
    server,
    manager,
    store,
    listen: (requested, host = '0.0.0.0') =>
      new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(requested, host, () => {
          port = (server.address() as { port: number }).port;
          resolve(port);
        });
      }),
    close: () =>
      new Promise(resolve => {
        timers.forEach(clearInterval);
        for (const [ws, { conn }] of sockets) {
          ws.removeAllListeners('close');
          manager.disconnect(conn);
          ws.terminate();
        }
        manager.persist();
        sockets.clear();
        wss.close();
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
