import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { lanAddresses } from './net';
import { strongEngineAvailable } from './http';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const clientDir = join(here, 'client');
const port = Number(process.env.PORT) || 3000;

if (!existsSync(join(clientDir, 'index.html'))) {
  console.warn('The web app is not built yet. Run "npm run build" first.');
}

const app = createApp({
  dataDir: process.env.DATA_DIR || join(root, 'data'),
  clientDir,
  engineFullDir: join(root, 'engine-full'),
});

try {
  await app.listen(port);
} catch (e) {
  const code = (e as NodeJS.ErrnoException).code;
  console.error(code === 'EADDRINUSE' ? `Port ${port} is already in use. Close the other copy, or set PORT to another number.` : e);
  process.exit(1);
}

console.log('\n  LAN Chess is running. No internet needed.\n');
console.log(`  On this PC:        http://localhost:${port}`);
const addresses = lanAddresses();
for (const a of addresses) console.log(`  On the other PC:   http://${a.address}:${port}   (${a.name})`);
if (!addresses.length) console.log('  No network found: connect to a router, hotspot or direct cable, then restart.');
if (strongEngineAvailable(join(root, 'engine-full'))) console.log('  Strong Stockfish build found.');
console.log('\n  Press Ctrl+C to stop.\n');

for (const signal of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP'] as const) {
  process.on(signal, () => void app.close().then(() => process.exit(0)));
}
