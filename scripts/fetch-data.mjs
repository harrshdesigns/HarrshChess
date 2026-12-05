// One-time development download of the bundled data. The results are saved in client/public,
// so building and running the app never needs the internet.
//   node scripts/fetch-data.mjs [pieces|openings|puzzles]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parsePgn } from 'chessops/pgn';
import { parseSan } from 'chessops/san';

const only = process.argv[2];
const wanted = name => !only || only === name;
const LILA = 'https://raw.githubusercontent.com/lichess-org/lila/master/public/piece';

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.text();
}

async function pieces() {
  const names = ['K', 'Q', 'R', 'B', 'N', 'P'];
  // cburnett ships inside the chessground package as data URIs.
  const css = readFileSync('node_modules/@lichess-org/chessground/assets/chessground.cburnett.css', 'utf8');
  const roles = { pawn: 'P', bishop: 'B', knight: 'N', rook: 'R', queen: 'Q', king: 'K' };
  mkdirSync('client/public/pieces/cburnett', { recursive: true });
  for (const [, role, color, data] of css.matchAll(/piece\.(\w+)\.(white|black)\s*\{\s*background-image:\s*url\('data:image\/svg\+xml;base64,([^']+)'\)/g)) {
    writeFileSync(`client/public/pieces/cburnett/${color[0]}${roles[role]}.svg`, Buffer.from(data, 'base64'));
  }
  for (const set of ['chessnut', 'rhosgfx', 'fantasy', 'celtic']) {
    mkdirSync(`client/public/pieces/${set}`, { recursive: true });
    for (const color of ['w', 'b']) {
      for (const p of names) writeFileSync(`client/public/pieces/${set}/${color}${p}.svg`, await get(`${LILA}/${set}/${color}${p}.svg`));
    }
    console.log(`pieces: ${set}`);
  }
}

async function openings() {
  const book = {};
  for (const letter of 'abcde') {
    const tsv = await get(`https://raw.githubusercontent.com/lichess-org/chess-openings/master/${letter}.tsv`);
    for (const line of tsv.split('\n').slice(1)) {
      const [eco, name, pgn] = line.trim().split('\t');
      if (!pgn) continue;
      const pos = Chess.default();
      let ok = true;
      for (const node of parsePgn(pgn)[0].moves.mainline()) {
        const move = parseSan(pos, node.san);
        if (!move) { ok = false; break; }
        pos.play(move);
        // Positions passed through on the way are "book" too, even without a name of their own.
        book[makeFen(pos.toSetup(), { epd: true })] ??= 0;
      }
      if (ok) book[makeFen(pos.toSetup(), { epd: true })] = `${eco}|${name}`;
    }
  }
  mkdirSync('client/public/data', { recursive: true });
  writeFileSync('client/public/data/openings.json', JSON.stringify(book));
  console.log(`openings: ${Object.keys(book).length} positions`);
}

/**
 * Samples the Lichess puzzle database (CC0) until every rating band is full.
 * The file is pzstd: each compressed frame is preceded by a 12 byte header giving its length,
 * so only the first few frames (about 9 MB each) are downloaded.
 */
async function puzzles() {
  const URL_ = 'https://database.lichess.org/lichess_db_puzzle.csv.zst';
  const PER_BAND = 400;
  const range = async (from, length) => {
    const res = await fetch(URL_, { headers: { range: `bytes=${from}-${from + length - 1}` } });
    if (res.status !== 206) throw new Error(`puzzles: ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  };
  const bands = new Map();
  const out = [];
  let offset = 0;
  let rest = '';
  for (let frame = 0; frame < 8 && out.length < 4000; frame++) {
    const header = await range(offset, 12);
    if (header.readUInt32LE(0) !== 0x184d2a50) throw new Error('puzzles: unexpected file format');
    const size = header.readUInt32LE(8);
    const text = rest + zstdDecompressSync(await range(offset + 12, size)).toString('utf8');
    offset += 12 + size;
    const lines = text.split(String.fromCharCode(10));
    rest = lines.pop();
    for (const line of lines) {
      const [id, fen, moves, rating, deviation, popularity, plays, themes] = line.split(',');
      if (id === 'PuzzleId' || Number(popularity) < 85 || Number(plays) < 500 || Number(deviation) > 90) continue;
      const band = Math.min(12, Math.max(0, Math.floor((Number(rating) - 400) / 200)));
      const count = bands.get(band) ?? 0;
      if (count >= PER_BAND) continue;
      bands.set(band, count + 1);
      out.push([id, fen, moves, Number(rating), themes]);
    }
    console.log(`puzzles: ${out.length} after ${(offset / 1e6).toFixed(1)} MB`);
  }
  out.sort((a, b) => a[3] - b[3]);
  mkdirSync('client/public/data', { recursive: true });
  writeFileSync('client/public/data/puzzles.json', JSON.stringify(out));
}

if (wanted('pieces')) await pieces();
if (wanted('openings')) await openings();
if (wanted('puzzles')) await puzzles();
process.exit(0);
