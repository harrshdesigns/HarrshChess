import { expect, test } from '@playwright/test';
import { click, expectMoves, GUEST, HOST, lanIp, openPage, type } from './helpers';

test('a full LAN game between two browsers, with fair play, reconnect, offers, chat and spectator', async ({ browser }) => {
  test.skip(!lanIp, 'no LAN address on this machine');
  const problems: string[] = [];
  const host = await openPage(browser, HOST, problems, { name: 'Alice' });
  const guest = await openPage(browser, GUEST, problems, { name: 'Bob' });
  expect(await guest.evaluate(() => window.isSecureContext)).toBe(false);

  // Lobby: LAN address and QR code on the host. (Refusing room creation from another PC is covered by the unit tests.)
  await expect(host.getByRole('button', { name: `http://${lanIp}:`, exact: false })).toBeVisible();
  await expect(host.locator('img.qr')).toBeVisible();

  await host.getByLabel('I play').selectOption('white');
  await host.getByLabel('Rated').check();
  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByTestId('room-code').textContent())!.trim();
  expect(code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/);

  await guest.getByLabel('Room code').fill(code.toLowerCase());
  await guest.getByRole('button', { name: 'Join' }).click();
  await expect(guest.getByText('Fair play:')).toBeVisible();
  await expect(host.locator('.presence.on')).toHaveCount(2);

  // Fair play: no engine, hints or openings while the game is live, in UI and on the server.
  for (const page of [host, guest]) {
    expect(await page.evaluate(() => fetch('/engine/stockfish.js').then(r => r.status))).toBe(403);
    expect(await page.evaluate(() => fetch('/data/openings.json').then(r => r.status))).toBe(403);
  }
  await expect(guest.locator('.opening')).toHaveCount(0);
  await expect(guest.getByRole('button', { name: 'Analyse this game' })).toHaveCount(0);

  // Board clicks on both sides.
  await click(host, 'e2', 'e4');
  await expectMoves(guest, 1);
  await click(guest, 'e7', 'e5', 'black');
  await expectMoves(host, 2);

  // Takeback.
  await guest.getByRole('button', { name: 'Takeback' }).click();
  await host.getByRole('button', { name: 'Allow' }).click();
  await expectMoves(host, 1);
  await type(guest, 'e5');
  await expectMoves(host, 2);

  // Chat.
  await guest.getByLabel('Chat message').fill('hello from the other PC');
  await guest.getByLabel('Chat message').press('Enter');
  await expect(host.locator('.chat-log')).toContainText('Bob: hello from the other PC');

  // Draw offer declined.
  await host.getByRole('button', { name: 'Offer draw' }).click();
  await guest.getByRole('button', { name: 'Decline' }).click();
  await expect(host.locator('.chat-log')).toContainText('Draw offer declined');

  // Refresh restores the seat; the opponent sees the disconnect.
  await guest.reload();
  await expect(guest.locator('.player .badge', { hasText: 'you' })).toBeVisible();
  await expectMoves(guest, 2);

  // Cable pull: network gone, then back.
  await guest.context().setOffline(true);
  await guest.evaluate(() => window.dispatchEvent(new Event('offline')));
  await guest.close();
  await expect(host.locator('.presence.off')).toBeVisible({ timeout: 20_000 });
  const back = await guest.context().newPage();
  await guest.context().setOffline(false);
  await back.goto(`${GUEST}/#/room/${code}`);
  await expectMoves(back, 2);
  await expect(host.locator('.presence.off')).toHaveCount(0);

  const watcher = await openPage(browser, `${GUEST}/#/room/${code}/watch`, problems, { name: 'Carol' });
  await expect(watcher.getByText('spectating')).toBeVisible();
  await expect(host.getByText('1 watching')).toBeVisible();

  // Scholar's mate to finish.
  await click(host, 'f1', 'c4');
  await expectMoves(back, 3);
  await click(back, 'b8', 'c6', 'black');
  await expectMoves(host, 4);
  await click(host, 'd1', 'h5');
  await expectMoves(back, 5);
  await click(back, 'g8', 'f6', 'black');
  await expectMoves(host, 6);
  await click(host, 'h5', 'f7');
  for (const page of [host, back, watcher]) await expect(page.getByTestId('result')).toHaveText('White wins · Checkmate');

  // Assistance returns once the game is over.
  await expect(host.locator('.opening')).toBeVisible();
  expect(await back.evaluate(() => fetch('/engine/stockfish.js').then(r => r.status))).toBe(200);

  // Rematch swaps colours and keeps the score.
  await host.getByRole('button', { name: 'Rematch', exact: true }).click();
  await back.getByRole('button', { name: 'Accept rematch' }).click();
  await expectMoves(host, 0);
  await expect(host.locator('.player[data-color="black"]')).toContainText('Alice');
  await expect(host.locator('.player[data-color="black"] .score')).toHaveText('1');
  await host.getByRole('button', { name: 'Resign' }).click();
  await host.getByRole('button', { name: 'Sure?' }).click();
  await expect(back.getByTestId('result')).toHaveText('White wins · Resignation');

  // History, export and Elo on the host.
  await host.goto(`${HOST}/#/history`);
  await host.getByLabel('Search').fill('Alice');
  await expect(host.getByRole('button', { name: 'Replay' })).toHaveCount(1); // the resigned rematch had no moves
  const pgn = await back.evaluate(() => fetch('/api/export.pgn').then(r => r.text()));
  expect(pgn).toContain('Qxf7#');
  expect(pgn).toContain('%clk');
  await host.goto(`${HOST}/#/profiles`);
  await expect(host.getByRole('cell', { name: 'Alice', exact: true })).toBeVisible();

  expect(problems).toEqual([]);
});

test('promotion picker, clocks and premove in a LAN game', async ({ browser }) => {
  test.skip(!lanIp, 'no LAN address on this machine');
  const problems: string[] = [];
  const host = await openPage(browser, HOST, problems, { name: 'Dan' });
  const guest = await openPage(browser, GUEST, problems, { name: 'Eve' });
  await host.getByLabel('I play').selectOption('white');
  await host.getByLabel('Custom start').fill('7k/P7/8/8/8/8/7p/K7 w - - 0 1');
  await host.getByLabel('Time control').selectOption({ label: 'Bullet 1+0' });
  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByTestId('room-code').textContent())!.trim();
  await guest.goto(`${GUEST}/#/room/${code}`);
  await expect(guest.getByText('Fair play:')).toBeVisible();

  // The guest queues a premove while it is White's turn.
  await click(guest, 'h8', 'g7', 'black');
  await click(host, 'a7', 'a8');
  await host.getByRole('button', { name: 'Promote to knight' }).click();
  // a8=N does not stop Kg7, so the premove is played automatically.
  await expectMoves(host, 2);
  await expect(host.locator('.move-flow')).toContainText('a8=N');
  await expect(host.locator('.move-flow')).toContainText('Kg7');
  // Both have moved once: the clock of the side to move runs.
  await expect(host.locator('.player[data-color="white"] .clock.running')).toBeVisible();
  await expect(host.locator('.player[data-color="white"] .time')).not.toHaveText('1:00', { timeout: 5000 });
  await host.getByRole('button', { name: '+15s opponent' }).click();
  await expect(guest.locator('.player[data-color="black"] .time')).toHaveText(/1:1[45]/);
  await host.getByRole('button', { name: 'Resign' }).click();
  await host.getByRole('button', { name: 'Sure?' }).click();
  expect(problems).toEqual([]);
});
