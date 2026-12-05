import { expect, test, type Page } from '@playwright/test';
import { HOST, openPage } from './helpers';

const board = async (page: Page) => (await page.locator('.board').first().boundingBox())!;
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test('on a phone the board takes the whole screen width, or the whole height when turned', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/local`, problems);
  await page.setViewportSize({ width: 390, height: 780 });
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect.poll(async () => (await board(page)).width).toBe(390);
  expect(await sideways(page)).toBe(0);

  await page.setViewportSize({ width: 844, height: 390 });
  await expect.poll(async () => (await board(page)).height).toBeGreaterThanOrEqual(376);
  const turned = await board(page);
  expect(turned.y + turned.height).toBeLessThanOrEqual(390);
  expect(await sideways(page)).toBe(0);

  await page.setViewportSize({ width: 390, height: 780 });
  for (const route of ['analysis', 'puzzles']) {
    await page.goto(`${HOST}/#/${route}`);
    await expect.poll(async () => (await board(page)).width).toBe(390);
    expect(await sideways(page)).toBe(0);
  }
  expect(problems).toEqual([]);
});
