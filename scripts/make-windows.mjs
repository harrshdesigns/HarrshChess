// Adds LanChess.exe to the portable folder and packs it into the installer, release/LanChess-Setup.exe.
// Both are compiled with the C# compiler that ships with Windows.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const out = 'portable/LanChess';
mkdirSync('release', { recursive: true });

// A Windows icon file can simply wrap a PNG.
const png = readFileSync('client/public/icons/icon-192.png');
const header = Buffer.from([0, 0, 1, 0, 1, 0, 192, 192, 0, 0, 1, 0, 32, 0, 0, 0, 0, 0, 22, 0, 0, 0]);
header.writeUInt32LE(png.length, 14);
writeFileSync('release/icon.ico', Buffer.concat([header, png]));

const csc = join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
const compile = (target, source, ...options) =>
  execFileSync(csc, ['/nologo', '/target:winexe', `/out:${target}`, '/win32icon:release/icon.ico', '/r:System.Windows.Forms.dll', ...options, join('windows', source)], { stdio: 'inherit' });
compile(join(out, 'LanChess.exe'), 'LanChess.cs', '/r:System.Drawing.dll');

// The installer carries the whole folder inside it. Saved games stay out.
const payload = 'release/app.zip';
rmSync(payload, { force: true });
const files = readdirSync(out).filter(name => name !== 'data');
execFileSync(join(process.env.WINDIR, 'System32/tar.exe'), ['-a', '-c', '-f', payload, '-C', 'portable', ...files.map(f => `LanChess/${f}`)], { stdio: 'inherit' });

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
writeFileSync('release/version.cs', `[assembly: System.Reflection.AssemblyVersion("${version}.0")]\n`);
compile('release/LanChess-Setup.exe', 'Setup.cs', `/resource:${payload},app.zip`, '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll', join('release', 'version.cs'));
for (const file of [payload, 'release/icon.ico', 'release/version.cs', 'release/LanChess-Windows.zip']) rmSync(file, { force: true });
console.log('Windows installer ready: release/LanChess-Setup.exe');
