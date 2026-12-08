import { expect, test } from '@playwright/test';
import { expectMoves, GUEST, HOST, lanIp, openPage, type } from './helpers';

test('checkmate shows a victory sign to the winner and a defeat sign to the loser', async ({ browser }) => {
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
  await type(host, 'f3');
  await expectMoves(guest, 1);
  await type(guest, 'e5');
  await expectMoves(host, 2);
  await type(host, 'g4');
  await expectMoves(guest, 3);
  await type(guest, 'Qh4');

  await expect(guest.getByTestId('result-banner')).toContainText('Checkmate!');
  await expect(guest.getByTestId('result-banner')).toContainText('Victory!');
  await expect(host.getByTestId('result-banner')).toContainText('Defeat');
  await guest.waitForTimeout(600); // the sign fades in
  await guest.screenshot({ path: 'test-results/result-victory.png' });
  await host.screenshot({ path: 'test-results/result-defeat.png' });
  await host.getByRole('button', { name: 'Close result' }).click();
  await expect(host.getByTestId('result-banner')).toHaveCount(0);

  // Pass and play names the winner.
  await host.goto(`${HOST}/#/local`);
  await host.getByRole('button', { name: 'Start game' }).click();
  for (const move of ['f3', 'e5', 'g4', 'Qh4']) await type(host, move);
  await expect(host.getByTestId('result-banner')).toContainText('Black wins');
  expect(problems).toEqual([]);
});
