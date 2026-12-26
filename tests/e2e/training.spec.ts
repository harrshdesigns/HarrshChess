import { expect, test } from '@playwright/test';
import puzzles from '../../client/public/data/puzzles.json' with { type: 'json' };
import { dailyIndex, dayOf } from '../../shared/training';
import { HOST, openPage, type } from './helpers';

test('solving the daily puzzle starts a streak', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/puzzles/daily`, problems);
  await expect(page.getByTestId('streak')).toContainText('Streak: 0');
  const pool = (puzzles as [string, string, string, number, string][]).filter(p => p[3] >= 900 && p[3] <= 1700);
  const puzzle = pool[dailyIndex(dayOf(new Date()), pool.length)]!;
  await expect(page.getByTestId('puzzle')).toContainText(puzzle[0]);
  // Play the solver's moves, which are every second one after the opponent's first.
  const solution = puzzle[2].split(' ');
  for (let i = 1; i < solution.length; i += 2) {
    await expect(page.locator('.phone-strip button')).toHaveCount(i);
    await type(page, solution[i]!);
  }
  await expect(page.getByTestId('puzzle')).toContainText('Solved!');
  await expect(page.getByTestId('streak')).toContainText('Streak: 1');
  expect(problems).toEqual([]);
});

test('puzzle rush runs against the clock, and lessons and endgames open', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/puzzles/rush`, problems);
  await page.getByRole('button', { name: /^3 minutes/ }).click();
  await expect(page.getByTestId('rush')).toContainText('0 solved');
  await page.getByRole('button', { name: 'Stop' }).click();

  await page.goto(`${HOST}/#/lessons`);
  await page.getByRole('button', { name: /The fork/ }).click();
  await expect(page.getByText('The fork · 1 of 5')).toBeVisible();
  await page.getByRole('button', { name: 'Back to lessons' }).click();
  await page.getByRole('button', { name: /Mate with a queen/ }).click();
  await type(page, 'Qd4').catch(() => {});
  await expect(page.getByTestId('endgame')).toContainText('Mate with a queen');
  expect(problems).toEqual([]);
});

test('a new device gets a welcome once, in the language chosen', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(HOST);
  const welcome = page.getByRole('dialog', { name: 'Welcome' });
  await expect(welcome).toBeVisible();
  await welcome.getByLabel('Language').selectOption('hi');
  await expect(welcome.getByRole('heading')).toContainText('आपका स्वागत है');
  // The buttons are in Hindi by now: the first one is Skip.
  await welcome.getByRole('button').filter({ hasText: 'छोड़ें' }).click();
  await expect(page.getByRole('heading', { name: 'शतरंज खेलें' })).toBeVisible();
  await page.reload();
  await expect(welcome).toHaveCount(0);
});
