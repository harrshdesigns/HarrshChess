import { expect, test } from '@playwright/test';
import { click, expectMoves, GUEST, HOST, lanIp, openPage, type } from './helpers';

test('opening practice warns when you leave the line', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/practice`, problems);
  await page.getByLabel('Find an opening').fill('italian game');
  await page.getByRole('option', { name: /C50 Italian Game$/ }).click();
  await page.getByLabel('Include its variations').uncheck();
  await page.getByRole('button', { name: 'Start drill' }).click();
  await type(page, 'd4');
  await expect(page.getByRole('alert')).toContainText('You left the line. d4 is not a book move here. Expected: e4');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expectMoves(page, 0);
  for (const [i, move] of ['e4', 'Nf3', 'Bc4'].entries()) {
    await type(page, move);
    await expectMoves(page, Math.min(i * 2 + 2, 5));
  }
  await expect(page.getByTestId('drill')).toContainText('Line complete with 1 slip');
  // Stockfish takes over after the line.
  await expectMoves(page, 6);
  await page.screenshot({ path: 'test-results/new-practice.png' });
  await page.getByRole('button', { name: 'Choose opening' }).click();
  await expect(page.getByText('0/1 clean')).toBeVisible();
  await page.screenshot({ path: 'test-results/new-practice-setup.png' });
  expect(problems).toEqual([]);
});

test('personal stats from this device', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/history`, problems, { name: 'Ann' });
  await page.getByLabel('PGN to import').fill('[White "Ann"]\n[Black "Bob"]\n\n1. e4 d5 1-0\n\n[White "Bob"]\n[Black "Ann"]\n\n1. e4 c5 1-0\n\n[White "Ann"]\n[Black "Bob"]\n\n1. d4 d5 1/2-1/2');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('Imported 3 games')).toBeVisible();
  await page.goto(`${HOST}/#/stats`);
  await expect(page.getByTestId('totals')).toContainText('50%');
  await expect(page.getByRole('row', { name: /Sicilian Defense/ })).toContainText('0 / 0 / 1');
  await expect(page.getByRole('row', { name: /^White/ })).toContainText('75%');
  await page.screenshot({ path: 'test-results/new-stats.png', fullPage: true });
  expect(problems).toEqual([]);
});

test('pass-and-play resumes after a reload and moves to the miniplayer and back', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/local`, problems);
  await page.getByRole('button', { name: 'Start game' }).click();
  await type(page, 'e4');
  await type(page, 'e5');
  await page.reload();
  await expect(page.getByTestId('resume')).toContainText('1 move');
  await page.getByRole('button', { name: 'Resume' }).click();
  await expectMoves(page, 2);

  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Miniplayer' }).click()]);
  await popup.setViewportSize({ width: 440, height: 440 });
  await expect(page.getByText('Playing in the miniplayer')).toBeVisible();
  await expectMoves(popup, 2);
  await click(popup, 'g1', 'f3');
  await expectMoves(popup, 3);
  const board = (await popup.locator('.board').boundingBox())!;
  expect(board.x + board.width).toBeLessThanOrEqual(440);
  expect(board.width).toBeGreaterThan(300);
  await popup.screenshot({ path: 'test-results/new-mini.png' });
  await popup.close();
  await expectMoves(page, 3);
  expect(problems).toEqual([]);
});

test('a LAN game can be left, resumed from the lobby and played in the miniplayer', async ({ browser }) => {
  test.skip(!lanIp, 'no LAN address on this machine');
  const problems: string[] = [];
  const host = await openPage(browser, HOST, problems, { name: 'Kim' });
  const guest = await openPage(browser, GUEST, problems, { name: 'Lee' });
  await host.getByLabel('I play').selectOption('white');
  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByTestId('room-code').textContent())!;
  await guest.getByLabel('Room code').fill(code);
  await guest.getByRole('button', { name: 'Join' }).click();
  await expect(host.locator('.player[data-color="black"]')).toContainText('Lee');
  await type(host, 'e4');
  await expectMoves(guest, 1);
  await type(guest, 'e5');
  await expectMoves(host, 2);

  // Both leave; the game waits.
  await host.goto(`${HOST}/#/`);
  await guest.goto(`${GUEST}/#/`);
  const mine = guest.getByTestId('open-games').locator('.open-game', { hasText: code });
  await expect(mine).toContainText('Kim vs Lee');
  await guest.screenshot({ path: 'test-results/new-lobby.png' });
  await mine.getByRole('button', { name: 'Resume' }).click();
  await expect(guest.locator('.side').getByText('Game paused')).toBeVisible();
  await host.getByTestId('open-games').locator('.open-game', { hasText: code }).getByRole('button', { name: 'Resume' }).click();
  await expect(guest.locator('.side').getByText('Game paused')).toHaveCount(0);
  await expectMoves(host, 2);

  const [popup] = await Promise.all([guest.waitForEvent('popup'), guest.getByRole('button', { name: 'Miniplayer' }).click()]);
  await popup.setViewportSize({ width: 440, height: 440 });
  await expectMoves(popup, 2);
  await type(host, 'Nf3');
  await expectMoves(popup, 3);
  await click(popup, 'b8', 'c6', 'black');
  await expectMoves(host, 4);
  await popup.screenshot({ path: 'test-results/new-mini-lan.png' });
  await host.screenshot({ path: 'test-results/new-room.png' });
  await popup.close();
  await expectMoves(guest, 4);
  await expect(guest.getByText('This seat was opened')).toHaveCount(0);
  // Leave nothing live behind for other tests.
  await host.getByRole('button', { name: 'Resign' }).click();
  await host.getByRole('button', { name: 'Sure?' }).click();
  await expect(guest.getByTestId('result')).toBeVisible();
  expect(problems).toEqual([]);
});
