// Builds portable/LanChess: copy that folder to any Windows PC and double-click start-chess.bat.
// The Node runtime is the one running this script, so build on the same kind of PC (e.g. 64-bit Windows).
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';

const out = 'portable/LanChess';
if (!existsSync('dist/server.mjs')) throw new Error('Run "npm run build" first.');

// Keep saved games if the portable folder is rebuilt in place.
for (const name of ['runtime', 'dist', 'source', 'engine-full']) rmSync(join(out, name), { recursive: true, force: true });
mkdirSync(join(out, 'runtime'), { recursive: true });

cpSync(process.execPath, join(out, 'runtime', basename(process.execPath)));
cpSync('dist', join(out, 'dist'), { recursive: true });
for (const file of ['start-chess.bat', 'README.md', 'LICENSE', 'LICENSES.md']) cpSync(file, join(out, file));
if (existsSync('engine-full')) cpSync('engine-full', join(out, 'engine-full'), { recursive: true });

// This project is GPL-3.0: ship its source along with the build.
const source = join(out, 'source');
for (const path of ['client', 'server', 'shared', 'scripts', 'tests', 'windows', 'android', 'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'vitest.config.ts', 'playwright.config.ts', 'start-chess.bat', 'README.md', 'LICENSE', 'LICENSES.md']) {
  cpSync(path, join(source, path), { recursive: true });
}

console.log(`Portable folder ready: ${out}\nCopy it to the other PC and run start-chess.bat (no Node.js or internet needed).`);
