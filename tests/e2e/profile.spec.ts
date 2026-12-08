import { expect, test } from '@playwright/test';
import { expectMoves, GUEST, HOST, lanIp, openPage, type } from './helpers';

test('a titled profile is created, beats nobody yet, and gets a review and rating after a bot game', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/profiles`, problems);
  await page.getByLabel('Profile name').fill('Magda');
  await page.getByLabel('Profile title').selectOption('IM');
  await page.getByLabel('Starting level').selectOption('1200');
  await page.getByRole('button', { name: 'Create profile' }).click();
  await expect(page.locator('.profile-head h1')).toContainText('IM Magda');
  await expect(page.getByTestId('bot-rating')).toHaveText('1200');

  await page.goto(`${HOST}/#/computer/felix`);
  await page.getByRole('button', { name: 'White', exact: true }).click();
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.locator('.player[data-color="white"]')).toContainText('IM');
  // Felix opens with a book move, so the game is in his repertoire.
  await type(page, 'e4');
  await expectMoves(page, 2);
  await page.getByRole('button', { name: /Resign/ }).click();
  await page.getByRole('button', { name: 'Sure?' }).click();
  await expect(page.getByTestId('result-banner')).toContainText(/Rating 11\d\d -\d+/);
  await expect(page.getByTestId('game-review')).toContainText('Accuracy', { timeout: 40_000 });
  await expect(page.getByTestId('game-review')).toContainText('Blunder');
  await page.getByRole('button', { name: 'Review moves' }).click();
  await expect(page.getByTestId('review')).toBeVisible({ timeout: 40_000 });

  await page.goto(`${HOST}/#/profiles`);
  await expect(page.getByTestId('bot-rating')).not.toHaveText('1200');
  await expect(page.getByTestId('rating-graph')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review', exact: true })).toHaveCount(1);
  expect(problems).toEqual([]);
});

test('a hint makes a bot game unrated', async ({ browser }) => {
  const page = await openPage(browser, `${HOST}/#/computer/pip`, [], { name: 'Nils' });
  await page.getByRole('button', { name: 'Start game' }).click();
  await expect(page.getByText('Rated: this game counts')).toBeVisible();
  await page.getByRole('button', { name: 'Hint' }).click();
  await expect(page.getByText('Not rated.')).toBeVisible();
});

test('the opponent sees your title', async ({ browser }) => {
  test.skip(!lanIp, 'no LAN address on this machine');
  const host = await openPage(browser, `${HOST}/#/profiles`, [], { name: '' });
  await host.getByLabel('Profile name').fill('Titus');
  await host.getByLabel('Profile title').selectOption('GM');
  await host.getByRole('button', { name: 'Create profile' }).click();
  await host.goto(`${HOST}/#/`);
  await host.getByLabel('I play').selectOption('white');
  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByTestId('room-code').textContent())!;
  const guest = await openPage(browser, `${GUEST}/#/room/${code}`, [], { name: 'Vera' });
  await expect(guest.locator('.player[data-color="white"] .title-tag')).toHaveText('GM');
  await expect(guest.locator('.player[data-color="black"] .title-tag')).toHaveCount(0);
});
