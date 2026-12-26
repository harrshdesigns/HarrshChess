// Draws the app icons: a champagne-gold knight on graphite glass. Run after changing them: node scripts/make-icons.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

// The knight's outline and features are from the bundled cburnett set (see LICENSES.md).
const BODY = 'M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21';
const HEAD = 'M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.900 2-3.500c-.73-.994-.5-2-.5-3 1-1 3 2.500 3 2.500h2s.78-1.992 2.500-3c1 0 1 3 1 3';
const EYES = 'M9.500 25.500a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0zm5.433-9.750a.5 1.500 30 1 1-.866-.5.5 1.500 30 1 1 .866.5z';

/** The knight, `share` of a 512 square wide, centred. */
function knight(share, fill, detail) {
  const scale = (512 * share) / 34;
  return `<g transform="translate(256 256) scale(${scale}) translate(-22 -23.500)" stroke-linejoin="round" stroke-linecap="round">
    <path d="${BODY}" fill="${fill}"/><path d="${HEAD}" fill="${fill}"/>
    <path d="M24 18c.38 2.910-5.550 7.370-8 9" fill="none" stroke="${detail}" stroke-width="1.100"/>
    <path d="${EYES}" fill="${detail}" stroke="${detail}" stroke-width="0.800"/></g>`;
}

const DEFS = `<defs>
  <linearGradient id="back" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3b3e47"/><stop offset=".55" stop-color="#17181c"/><stop offset="1" stop-color="#2b241a"/></linearGradient>
  <radialGradient id="glow" cx=".5" cy=".48" r=".48"><stop offset="0" stop-color="#d9bd85" stop-opacity=".34"/><stop offset="1" stop-color="#d9bd85" stop-opacity="0"/></radialGradient>
  <linearGradient id="gold" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="#fbeecb"/><stop offset=".45" stop-color="#d9bd85"/><stop offset="1" stop-color="#9c7b3f"/></linearGradient>
  <linearGradient id="shine" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
</defs>`;

// Two squares of a chessboard, faint, behind the glass.
const BOARD = '<g fill="#fff" opacity=".045"><rect x="256" width="256" height="256"/><rect y="256" width="256" height="256"/></g>';
const BACK = `<rect width="512" height="512" fill="url(#back)"/>${BOARD}<rect width="512" height="512" fill="url(#glow)"/>`;
const svg = inner => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${DEFS}${inner}</svg>`;

/** The whole icon; `radius` 0 leaves the corners to the phone. */
const tile = (radius, share) =>
  svg(`<clipPath id="tile"><rect width="512" height="512" rx="${radius}"/></clipPath><g clip-path="url(#tile)">${BACK}
    <path d="M0 0H512V190C380 250 150 250 0 205Z" fill="url(#shine)"/>${knight(share, 'url(#gold)', '#1d1709')}
    <rect x="5" y="5" width="502" height="502" rx="${Math.max(0, radius - 5)}" fill="none" stroke="#fff" stroke-opacity="${radius ? '.22' : '0'}" stroke-width="6"/></g>`);

const out = 'client/public/icons';
const android = 'android/res/drawable-nodpi';
mkdirSync(out, { recursive: true });
mkdirSync(android, { recursive: true });
writeFileSync(`${out}/icon.svg`, tile(112, 0.7));

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
const page = await browser.newPage();
for (const [file, size, art] of [
  [`${out}/icon-192.png`, 192, tile(112, 0.7)],
  [`${out}/icon-512.png`, 512, tile(112, 0.7)],
  [`${out}/maskable-512.png`, 512, tile(0, 0.56)],
  [`${out}/apple-touch-icon.png`, 180, tile(0, 0.66)],
  // Android cuts its own shape out of two layers, of which only the middle two thirds are sure to show.
  [`${android}/icon_back.png`, 432, svg(BACK)],
  [`${android}/icon_front.png`, 432, svg(knight(0.48, 'url(#gold)', '#1d1709'))],
  // The status bar shows only the shape, in white.
  [`${android}/notify.png`, 96, svg(knight(0.9, '#fff', '#fff'))],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<body style="margin:0">${art.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body>`);
  await page.screenshot({ path: file, omitBackground: true });
}
await browser.close();
console.log(`Icons written to ${out} and ${android}`);
