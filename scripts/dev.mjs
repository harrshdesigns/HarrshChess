// Development: the game server on :3000 (rebuilt once) and the Vite dev server with a proxy to it.
import { spawn } from 'node:child_process';

const run = (args) => spawn(process.execPath, args, { stdio: 'inherit' });
run(['scripts/build-server.mjs']).on('exit', code => {
  if (code) process.exit(code);
  run(['dist/server.mjs']);
  run(['node_modules/vite/bin/vite.js']);
});
