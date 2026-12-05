import { expect, test, type Page } from '@playwright/test';
import { click, expectMoves, HOST, moves, openPage, type } from './helpers';

/** Presses the Miniplayer button and returns the popup at its real size. */
async function popOut(page: Page) {
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Miniplayer' }).click()]);
  await popup.setViewportSize({ width: 440, height: 440 });
  await expect(page.getByText('Playing in the miniplayer')).toBeVisible();
  return popup;
}

/** The board fills the window, and nothing else is on screen. */
async function boardOnly(popup: Page) {
  const board = popup.locator('.board');
  await expect.poll(async () => (await board.boundingBox())?.width).toBe(440);
  expect(await board.boundingBox()).toEqual({ x: 0, y: 0, width: 440, height: 440 });
  await expect(popup.locator('button:visible, input:visible, .card:visible, .player:visible, header, .eval-bar:visible')).toHaveCount(0);
}

test('the analysis board moves to the miniplayer and back', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/analysis`, problems);
  await click(page, 'e2', 'e4');
  await click(page, 'e7', 'e5');
  await expectMoves(page, 2);
  await page.getByRole('button', { name: /Engine off/ }).click();
  await page.getByRole('button', { name: 'Back', exact: true }).click();

  const popup = await popOut(page);
  await boardOnly(popup);
  // A second reply to 1. e4 becomes a variation.
  await click(popup, 'c7', 'c5');
  await expect(moves(popup)).toHaveCount(3);
  await popup.keyboard.press('ArrowLeft');
  await popup.keyboard.press('ArrowRight');
  await popup.screenshot({ path: 'test-results/mini-analysis.png' });
  await popup.close();

  await expectMoves(page, 3);
  await expect(page.locator('.move-flow button.move.current')).toHaveText('e5');
  expect(problems).toEqual([]);
});

test('puzzles carry on in the miniplayer without any buttons', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/puzzles`, problems);
  const title = page.getByTestId('puzzle').locator('strong').first();
  const name = await title.textContent();
  await page.getByRole('button', { name: 'Show move' }).click();

  const popup = await popOut(page);
  await boardOnly(popup);
  await expect(popup.getByTestId('puzzle').locator('strong').first()).toHaveText(name!);
  // Play the solution through (the buttons are hidden, so press it from the page).
  const shown = popup.getByTestId('puzzle').locator('strong').first();
  for (let i = 0; i < 20 && (await shown.textContent()) === name; i++) {
    await popup.evaluate(() => [...document.querySelectorAll('button')].find(b => b.textContent === 'Play it')?.click());
    await popup.waitForTimeout(700);
  }
  // Solved, so the next puzzle arrived by itself.
  await expect(shown).not.toHaveText(name!);
  const second = await shown.textContent();
  await popup.screenshot({ path: 'test-results/mini-puzzle.png' });
  await popup.close();
  await expect(title).toHaveText(second!);
  expect(problems).toEqual([]);
});

test('an opening drill is played on the board alone', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/practice`, problems);
  await page.getByRole('button', { name: 'Start drill' }).click();
  await type(page, 'e4');
  await expectMoves(page, 2);

  const popup = await popOut(page);
  await boardOnly(popup);
  await expect(moves(popup)).toHaveCount(2);
  // Off the line: the move is taken back by itself.
  await click(popup, 'a2', 'a3');
  await expect(moves(popup)).toHaveCount(3);
  await expect(moves(popup)).toHaveCount(2);
  await popup.screenshot({ path: 'test-results/mini-practice.png' });
  await click(popup, 'g1', 'f3');
  await expect(moves(popup)).toHaveCount(4);
  await popup.close();

  await expectMoves(page, 4);
  expect(problems).toEqual([]);
});
