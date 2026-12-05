// Copies the Stockfish files out of node_modules.
//   default : lite single-threaded build -> client/public/engine  (bundled)
//   --full  : full single-threaded build -> ./engine-full         (optional "strong mode", ~95 MB)
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const full = process.argv.includes('--full');
const bin = 'node_modules/stockfish/bin';
const pattern = full ? /^stockfish-[\d.]+-single\.(js|wasm)$/ : /^stockfish-[\d.]+-lite-single\.(js|wasm)$/;
const out = full ? 'engine-full' : 'client/public/engine';
const base = full ? 'stockfish-full' : 'stockfish';

const files = readdirSync(bin).filter(f => pattern.test(f));
if (files.length !== 2) throw new Error(`Expected a .js and .wasm engine file in ${bin}, found: ${files.join(', ')}`);
mkdirSync(out, { recursive: true });
// The engine script finds its .wasm by swapping the extension, so both are renamed alike.
for (const file of files) copyFileSync(join(bin, file), join(out, `${base}.${file.split('.').pop()}`));
const license = 'node_modules/stockfish/Copying.txt';
if (existsSync(license)) copyFileSync(license, join(out, 'Copying.txt'));
console.log(`Engine copied to ${out}: ${files.join(', ')}`);
