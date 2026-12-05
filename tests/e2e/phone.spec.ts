import { expect, test, type Page } from '@playwright/test';
import { HOST, openPage } from './helpers';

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
