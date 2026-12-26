import { expect, test, type Page } from '@playwright/test';
import { click, HOST, openPage } from './helpers';

const board = async (page: Page) => (await page.locator('.board').first().boundingBox())!;
/** How far the middle of the board is from the middle of the screen. */
const offCentre = async (page: Page, axis: 'x' | 'y') => {
  const b = await board(page);
  const size = page.viewportSize()!;
  return Math.abs(axis === 'x' ? b.x + b.width / 2 - size.width / 2 : b.y + b.height / 2 - size.height / 2);
};
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('on a phone the board takes the whole screen width, or the whole height when turned', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/local`, problems);
  await page.setViewportSize({ width: 390, height: 780 });
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect.poll(async () => (await board(page)).width).toBe(390);
  await expect.poll(() => offCentre(page, 'y')).toBeLessThanOrEqual(3);
  expect(await sideways(page)).toBe(0);

  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(async () => (await board(page)).height).toBeGreaterThanOrEqual(376);
  await expect.poll(() => offCentre(page, 'x')).toBeLessThanOrEqual(3);
  const turned = await board(page);
  expect(turned.y + turned.height).toBeLessThanOrEqual(390);
  expect(await sideways(page)).toBe(0);

  await page.setViewportSize({ width: 390, height: 780 });
  for (const route of ['analysis', 'puzzles']) {
    await page.goto(`${HOST}/#/${route}`);
    await expect.poll(async () => (await board(page)).width).toBe(390);
    await expect.poll(() => offCentre(page, 'y')).toBeLessThanOrEqual(3);
    expect(await sideways(page)).toBe(0);
  }
  await page.screenshot({ path: 'test-results/phone-puzzle.png' });
  await page.goto(`${HOST}/#/local`);
  await page.getByRole('button', { name: 'Resume' }).or(page.getByRole('button', { name: 'Start game' })).first().click();
  await expect.poll(() => offCentre(page, 'y')).toBeLessThanOrEqual(3);
  await page.screenshot({ path: 'test-results/phone-local.png' });
  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(() => offCentre(page, 'x')).toBeLessThanOrEqual(3);
  const white = (await page.locator('.player[data-color="white"]').boundingBox())!;
  expect(white.y + white.height).toBeLessThanOrEqual(390);
  await page.screenshot({ path: 'test-results/phone-turned.png' });
  expect(problems).toEqual([]);
});

test('on a phone a game is one screen that does not scroll', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/local`, problems, { autoFlip: false, keyboardInput: false });
  await page.setViewportSize({ width: 360, height: 600 });
  await page.getByRole('button', { name: 'Start game' }).click();
  await click(page, 'e2', 'e4');
  await expect(page.locator('.phone-strip button')).toHaveText(['e4']);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.locator('.phone-strip .current')).toHaveCount(0);
  await expect(page.locator('.side')).toBeHidden();
  for (const [button, inside] of [['Game', 'Takeback'], ['More', 'Flip']] as const) {
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(page.locator('.side').getByRole('button', { name: inside })).toBeVisible();
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(page.locator('.side')).toBeHidden();
  }
  expect(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight])).toEqual([0, 0]);
  expect(problems).toEqual([]);
});

test('on a phone the pages fit the screen, with tabs to get around', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, HOST, problems);
  await page.setViewportSize({ width: 390, height: 780 });
  const fits = () => page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight]);
  await expect(page.getByLabel('Room code')).toBeHidden();
  await page.getByRole('tab', { name: 'Join game' }).click();
  await expect(page.getByLabel('Room code')).toBeVisible();
  await page.getByRole('button', { name: 'Menu' }).click();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('tab', { name: 'Game' }).click();
  await expect(page.getByLabel('Sounds')).toBeVisible();
  for (const route of ['computer', 'local', 'practice', 'profiles', 'stats', 'history', 'editor']) {
    await page.goto(`${HOST}/#/${route}`);
    await expect(page.locator('.tab-bar')).toBeVisible();
    expect(await fits(), route).toEqual([0, 0]);
  }
  await page.goto(`${HOST}/#/computer`);
  await expect(page.getByRole('button', { name: 'Start game' })).toBeInViewport({ ratio: 1 });
  expect(problems).toEqual([]);
});

test('on a PC the board is in the middle of the window, with the panel beside it', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/local`, problems);
  await page.setViewportSize({ width: 1536, height: 860 });
  await page.getByRole('button', { name: 'Start game' }).click();
  for (const route of ['local', 'analysis', 'puzzles']) {
    if (route !== 'local') await page.goto(`${HOST}/#/${route}`);
    await expect.poll(() => offCentre(page, 'x'), route).toBeLessThanOrEqual(12);
    expect((await board(page)).width).toBeGreaterThan(600);
    const side = (await page.locator('.side').boundingBox())!;
    expect(side.x).toBeGreaterThan((await board(page)).x + (await board(page)).width);
    expect(side.x + side.width).toBeLessThanOrEqual(1536);
    await page.screenshot({ path: `test-results/pc-${route}.png` });
  }
  // A narrower window cannot centre it, but nothing may spill over.
  await page.setViewportSize({ width: 1100, height: 750 });
  await expect.poll(() => sideways(page)).toBeLessThanOrEqual(0);
  expect((await board(page)).width).toBeGreaterThan(450);
  expect(problems).toEqual([]);
});
