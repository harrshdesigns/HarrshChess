// Draws the app icons from the bundled knight. Run once after changing them: node scripts/make-icons.mjs
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const knight = `data:image/svg+xml;base64,${readFileSync('client/public/pieces/cburnett/wN.svg').toString('base64')}`;
const out = 'client/public/icons';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
const page = await browser.newPage();
// [file, size, share of the square the knight fills, corner radius]
for (const [file, size, fill, radius] of [
  ['icon-192.png', 192, 0.82, 0.2], ['icon-512.png', 512, 0.82, 0.2],
  ['maskable-512.png', 512, 0.62, 0], ['apple-touch-icon.png', 180, 0.76, 0],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0"><div style="width:${size}px;height:${size}px;border-radius:${size * radius}px;background:#277a52;display:grid;place-items:center">
    <img src="${knight}" style="width:${size * fill}px;height:${size * fill}px"></div></body>`,
  );
  await page.screenshot({ path: `${out}/${file}`, omitBackground: true });
}
await browser.close();
console.log(`Icons written to ${out}`);
