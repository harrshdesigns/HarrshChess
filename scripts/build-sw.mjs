// Writes dist/web/sw.js: the installed website keeps a full copy of itself, so everything but online play works offline.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = 'dist/web';
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter(f => f.isFile() && f.name !== 'sw.js')
  .map(f => join(f.parentPath, f.name))
  .sort();
const hash = createHash('sha256');
for (const file of files) hash.update(relative(root, file)).update(readFileSync(file));
const urls = files.map(f => `/${relative(root, f).replaceAll('\\', '/')}`).map(u => (u === '/index.html' ? '/' : u));

writeFileSync(
  join(root, 'sw.js'),
  `const CACHE = 'lanchess-${hash.digest('hex').slice(0, 12)}';
const FILES = ${JSON.stringify(urls)};

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then(open => (open[0] ? open[0].focus() : self.clients.openWindow('/'))));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  // The page itself comes from the network when there is one, so a new version arrives on the next visit.
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('/', { ignoreVary: true })));
    return;
  }
  event.respondWith(caches.match(event.request, { ignoreSearch: true, ignoreVary: true }).then(hit => hit || fetch(event.request)));
});
`,
);
console.log(`Service worker written: ${urls.length} files cached for offline use`);
