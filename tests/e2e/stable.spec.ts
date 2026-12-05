import { expect, test, type Page } from '@playwright/test';
import { click, expectMoves, GUEST, HOST, lanIp, openPage, type } from './helpers';

// Headless browsers hide scrollbars by default; real ones take up width.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const place = async (page: Page) => (await page.locator('.board').first().boundingBox())!;
const LINE = ['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'Nf3', 'Nf6', 'd4', 'c6', 'Bc4', 'Bf5', 'Bd2', 'e6', 'Qe2', 'Bb4', 'O-O-O', 'Nbd7', 'a3', 'Bxc3', 'Bxc3', 'Qc7', 'Ne5', 'Nxe5', 'dxe5', 'Nd5', 'Bd2', 'O-O-O'];

for (const size of [{ width: 1360, height: 900 }, { width: 1280, height: 620 }, { width: 960, height: 700 }]) {
  test(`the board stays put while the side panel changes (${size.width}x${size.height})`, async ({ browser }) => {
    const page = await openPage(browser, `${HOST}/#/local`, []);
    await page.setViewportSize(size);
    await page.getByRole('button', { name: 'Start game' }).click();
    const first = await place(page);
    for (const [i, move] of LINE.entries()) {
      await type(page, move);
      await expectMoves(page, i + 1);
      expect(await place(page), `after ${move}`).toEqual(first);
    }
    await page.context().close();
  });
}

test('each device keeps its own history', async ({ browser }) => {
  test.skip(!lanIp, 'no LAN address on this machine');
  const problems: string[] = [];
  const host = await openPage(browser, HOST, problems, { name: 'Hana' });
  const guest = await openPage(browser, GUEST, problems, { name: 'Gil' });
  await host.getByLabel('I play').selectOption('white');
  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByTestId('room-code').textContent())!;
  await guest.getByLabel('Room code').fill(code);
  await guest.getByRole('button', { name: 'Join' }).click();
  await expect(host.locator('.player[data-color="black"]')).toContainText('Gil');

  const first = await place(guest);
  for (const [i, [page, move]] of ([[host, 'f3'], [guest, 'e5'], [host, 'g4'], [guest, 'Qh4']] as const).entries()) {
    await type(page, move);
    await expectMoves(host, i + 1);
    await expectMoves(guest, i + 1);
    expect(await place(guest)).toEqual(first);
  }
  await expect(guest.getByTestId('result')).toHaveText('Black wins · Checkmate');
  // Seeing the finished game again must not store it twice.
  await guest.reload();
  await expect(guest.getByTestId('result')).toBeVisible();

  for (const page of [host, guest]) {
    const origin = page === host ? HOST : GUEST;
    await page.goto(`${origin}/#/history`);
    await page.getByLabel('Search').fill('Hana');
    await expect(page.getByRole('button', { name: 'Replay' })).toHaveCount(1);
    await page.reload();
    await page.getByLabel('Search').fill('Hana');
    await expect(page.getByRole('button', { name: 'Replay' })).toHaveCount(1);
  }

  // Deleting on one device leaves the other device and the host copy alone.
  await guest.getByRole('button', { name: 'Delete' }).click();
  await guest.getByRole('button', { name: 'Sure?' }).click();
  await expect(guest.getByText('No games found.')).toBeVisible();
  await guest.getByLabel('Show').selectOption('host');
  await expect(guest.getByRole('button', { name: 'Replay' })).toHaveCount(1);
  await host.reload();
  await host.getByLabel('Search').fill('Hana');
  await host.getByRole('button', { name: 'Replay' }).click();
  await expectMoves(host, 4);
  expect(problems).toEqual([]);
});

test('the board stays put in a LAN game when the side panel grows', async ({ browser }) => {
  test.skip(!lanIp, 'no LAN address on this machine');
  // At this height the panel used to outgrow the window mid-game, adding a scrollbar that pushed the board sideways.
  const host = await openPage(browser, HOST, [], { name: 'Ivo', keyboardInput: false });
  const guest = await openPage(browser, GUEST, [], { name: 'Jan', keyboardInput: false });
  for (const page of [host, guest]) await page.setViewportSize({ width: 1360, height: 898 });
  await host.getByLabel('I play').selectOption('white');
  await host.getByLabel('Time control').selectOption({ label: 'Unlimited (no clock)' });
  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByTestId('room-code').textContent())!;
  await guest.getByLabel('Room code').fill(code);
  await guest.getByRole('button', { name: 'Join' }).click();
  await expect(host.locator('.player[data-color="black"]')).toContainText('Jan');
  await expect(host.locator('.clock')).toHaveCount(0);

  const first = [await place(host), await place(guest)];
  const squares = ['e2e4', 'd7d5', 'e4d5', 'd8d5', 'b1c3', 'd5a5', 'g1f3', 'g8f6', 'd2d4', 'c7c6', 'f1c4', 'c8f5', 'c1d2', 'e7e6', 'd1e2', 'f8b4', 'e1c1', 'b8d7', 'a2a3', 'b4c3', 'd2c3', 'a5c7'];
  for (const [i, move] of squares.entries()) {
    const white = i % 2 === 0;
    await click(white ? host : guest, move.slice(0, 2), move.slice(2), white ? 'white' : 'black');
    await expectMoves(host, i + 1);
    await expectMoves(guest, i + 1);
    expect([await place(host), await place(guest)], `after ${move}`).toEqual(first);
  }
  for (const page of [host, guest]) {
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), 'the page itself never scrolls').toBeLessThanOrEqual(0);
  }
});
