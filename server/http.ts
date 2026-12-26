import { createReadStream, existsSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import type { GameSource } from '../shared/records';
import { joinPgn } from '../shared/summary';
import type { Manager } from './manager';
import { isHostAddress, isTrustedHost, lanAddresses, plainIp } from './net';
import type { Store } from './store';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

// Nothing may be loaded from anywhere but this server. The one outside address is the matchmaking
// service, contacted only when someone chooses to play online.
const CSP =
  "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; connect-src 'self' https://0.peerjs.com wss://0.peerjs.com https://api.github.com; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'";

const MAX_BODY = 4 * 1024 * 1024;

export interface HttpContext {
  clientDir: string;
  engineFullDir: string;
  store: Store;
  manager: Manager;
  port: () => number;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': MIME['.json'], 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown> | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) return null;
    chunks.push(chunk as Buffer);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return typeof value === 'object' && value ? value : null;
  } catch {
    return null;
  }
}

export function sameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

export const strongEngineAvailable = (dir: string) =>
  existsSync(join(dir, 'stockfish-full.js')) && existsSync(join(dir, 'stockfish-full.wasm'));

async function api(ctx: HttpContext, req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const ip = plainIp(req.socket.remoteAddress ?? '');
  const parts = url.pathname.split('/').slice(2).map(decodeURIComponent);
  const method = req.method ?? 'GET';
  if (method !== 'GET') {
    if (!sameOrigin(req)) return sendJson(res, 403, { error: 'Cross-origin request refused' });
    if (method === 'POST' && !req.headers['content-type']?.startsWith('application/json')) {
      return sendJson(res, 415, { error: 'JSON expected' });
    }
  }
  const filter = Object.fromEntries(url.searchParams);

  if (parts[0] === 'info' && method === 'GET') {
    return sendJson(res, 200, {
      urls: lanAddresses().map(a => ({ name: a.name, url: `http://${a.address}:${ctx.port()}` })),
      isHost: isHostAddress(ip),
      engineLocked: ctx.manager.isInLiveGame(ip),
      strongEngine: strongEngineAvailable(ctx.engineFullDir),
    });
  }
  if (parts[0] === 'rooms') {
    if (!parts[1] && method === 'POST') {
      const tokens = (await readBody(req))?.tokens;
      return sendJson(res, 200, ctx.manager.openRooms(ip, typeof tokens === 'object' && tokens ? (tokens as Record<string, unknown>) : {}));
    }
    if (parts[1] && method === 'DELETE') {
      if (!isHostAddress(ip)) return sendJson(res, 403, { error: 'Only the host PC can remove games' });
      return ctx.manager.discard(parts[1]) ? sendJson(res, 200, {}) : sendJson(res, 409, { error: 'That game is in use' });
    }
  }
  if (parts[0] === 'games') {
    if (!parts[1] && method === 'GET') return sendJson(res, 200, ctx.store.summaries(filter));
    if (!parts[1] && method === 'POST') {
      const body = await readBody(req);
      const source = body?.source as GameSource;
      if (typeof body?.pgn !== 'string' || !['local', 'computer', 'import', 'analysis'].includes(source)) {
        return sendJson(res, 400, { error: 'Bad request' });
      }
      try {
        return sendJson(res, 200, { ids: ctx.store.addPgn(body.pgn, source, body.rated === true) });
      } catch (e) {
        return sendJson(res, 400, { error: (e as Error).message });
      }
    }
    if (parts[1] && method === 'GET') {
      const game = ctx.store.getGame(parts[1]);
      return game ? sendJson(res, 200, game) : sendJson(res, 404, { error: 'No such game' });
    }
    if (parts[1] && method === 'DELETE') return sendJson(res, ctx.store.deleteGame(parts[1]) ? 200 : 404, {});
  }
  if (parts[0] === 'export.pgn' && method === 'GET') {
    res.writeHead(200, {
      'content-type': 'application/x-chess-pgn; charset=utf-8',
      'content-disposition': 'attachment; filename="lan-chess-games.pgn"',
      'cache-control': 'no-store',
    });
    return void res.end(joinPgn(ctx.store.listGames(filter)));
  }
  if (parts[0] === 'profiles') {
    if (method === 'GET') return sendJson(res, 200, ctx.store.profiles());
    if (method === 'POST') {
      const body = await readBody(req);
      const ok = typeof body?.name === 'string' && ctx.store.addProfile(body.name);
      return sendJson(res, ok ? 200 : 400, ok ? {} : { error: 'That name is empty or already used' });
    }
    if (method === 'DELETE' && parts[1]) return sendJson(res, ctx.store.deleteProfile(parts[1]) ? 200 : 404, {});
  }
  sendJson(res, 404, { error: 'Not found' });
}

function serveFile(res: ServerResponse, root: string, path: string, cache: string): boolean {
  const file = normalize(join(root, path));
  if (!file.startsWith(normalize(root) + sep) || !existsSync(file) || !statSync(file).isFile()) return false;
  res.writeHead(200, {
    'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': statSync(file).size,
    'cache-control': cache,
    'content-security-policy': CSP,
    'x-content-type-options': 'nosniff',
  });
  createReadStream(file).pipe(res);
  return true;
}

export async function handleRequest(ctx: HttpContext, req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    if (!isTrustedHost(req.headers.host)) return sendJson(res, 403, { error: 'Open this app by IP address' });
    const url = new URL(req.url ?? '/', 'http://local');
    if (url.pathname.startsWith('/api/')) return await api(ctx, req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Method not allowed' });
    let path = decodeURIComponent(url.pathname);
    if (path === '/') path = '/index.html';
    // Fair play: no engine or opening book for anyone in a live LAN game.
    const assists = /^\/+(engine|engine-full)\/|openings\.json$/i.test(path.replace(/\\/g, '/'));
    if (assists && ctx.manager.isInLiveGame(plainIp(req.socket.remoteAddress ?? ''))) {
      return sendJson(res, 403, { error: 'Disabled during a live game' });
    }
    const cache = assists || path.endsWith('.html') ? 'no-store' : path.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache';
    if (path.startsWith('/engine-full/')) {
      if (serveFile(res, ctx.engineFullDir, path.slice('/engine-full/'.length), cache)) return;
    } else if (serveFile(res, ctx.clientDir, path, cache)) return;
    sendJson(res, 404, { error: 'Not found' });
  } catch (e) {
    console.error(e);
    if (!res.headersSent) sendJson(res, 500, { error: 'Server error' });
  }
}
