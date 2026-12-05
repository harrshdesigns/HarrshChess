import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { lanAddresses } from '../../server/net';

export const PORT = 3123;
export const lanIp = lanAddresses()[0]?.address;
export const HOST = `http://localhost:${PORT}`;
/** The second PC is simulated through this machine's LAN address: plain HTTP, not a secure context. */
export const GUEST = lanIp ? `http://${lanIp}:${PORT}` : HOST;

/** Blocks anything that is not this server and records the attempt, along with page errors. */
export async function offline(context: BrowserContext, problems: string[]) {
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.protocol === 'data:' || url.protocol === 'blob:' || url.origin === HOST || url.origin === GUEST) return route.continue();
    problems.push(`external request: ${url.href}`);
    return route.abort();
  });
  context.on('page', page => watch(page, problems));
}

function watch(page: Page, problems: string[]) {
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  page.on('console', m => {
    if (m.type() !== 'error') return;
    // Intended: the 403 on engine files during a live game, and the simulated cable pull.
    if (!/403|ERR_INTERNET_DISCONNECTED/.test(m.text())) problems.push(`console: ${m.text()}`);
  });
}

export async function openPage(browser: Browser, url: string, problems: string[], settings: object = {}) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  await offline(context, problems);
  await context.addInitScript(s => {
    if (location.protocol.startsWith('http') && !localStorage.getItem('lanchess:settings')) localStorage.setItem('lanchess:settings', JSON.stringify(s));
  }, { sound: false, animation: 0, keyboardInput: true, ...settings });
  const page = await context.newPage();
  await page.goto(url);
  return page;
}

/** Clicks from one square to another on the board, as a player would. */
export async function click(page: Page, from: string, to?: string, orientation: 'white' | 'black' = 'white') {
  const board = page.locator('.board cg-board').first();
  const box = (await board.boundingBox())!;
  const point = (square: string) => {
    let file = square.charCodeAt(0) - 97;
    let rank = Number(square[1]) - 1;
    if (orientation === 'black') {
      file = 7 - file;
      rank = 7 - rank;
    }
    return [box.x + ((file + 0.5) * box.width) / 8, box.y + ((7 - rank + 0.5) * box.height) / 8] as const;
  };
  await page.mouse.click(...point(from));
  if (to) await page.mouse.click(...point(to));
}

export async function type(page: Page, move: string) {
  const input = page.getByLabel('Move input');
  await input.fill(move);
  await input.press('Enter');
}

export const moves = (page: Page) => page.locator('.move-flow button.move');

export async function expectMoves(page: Page, count: number) {
  await expect(moves(page)).toHaveCount(count);
}
