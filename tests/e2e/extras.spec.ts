import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { HOST, openPage, type } from './helpers';

test('a backup saved on one device restores on another, adding to what is there', async ({ browser }) => {
  const problems: string[] = [];
  const first = await openPage(browser, `${HOST}/#/profiles`, problems);
  await first.getByLabel('Profile name').fill('Ottilie');
  await first.getByRole('button', { name: 'Create profile' }).click();
  await first.goto(`${HOST}/#/settings`);
  const saving = first.waitForEvent('download');
  await first.getByRole('button', { name: 'Save backup' }).click();
  const file = await (await saving).path();
  expect(JSON.parse(await readFile(file, 'utf8')).app).toBe('lanchess');

  const second = await openPage(browser, `${HOST}/#/profiles`, problems);
  await second.getByLabel('Profile name').fill('Pernille');
  await second.getByRole('button', { name: 'Create profile' }).click();
  await second.goto(`${HOST}/#/settings`);
  second.on('dialog', d => void d.accept());
  const reloaded = second.waitForEvent('load');
  await second.getByLabel('Restore from a file').setInputFiles(file);
  await reloaded;
  await expect.poll(() => second.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('lanchess:cards') ?? '{}')).sort())).toEqual(['Ottilie', 'Pernille']);

  await second.getByLabel('Restore from a file').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('not a backup') });
  await expect(second.getByRole('alert')).toContainText('not a LAN Chess backup');
  expect(problems).toEqual([]);
});

test('on a phone, dragging the move strip steps through the game, and a result can be shared', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/local`, problems, { autoFlip: false });
  // Edge has a share window of its own, which a test cannot close: take the download instead.
  await page.evaluate(() => (navigator.canShare = () => false));
  await page.getByRole('button', { name: 'Start game' }).click();
  for (const move of ['f3', 'e5', 'g4', 'Qh4#']) await type(page, move);
  const saving = page.waitForEvent('download');
  await page.getByTestId('result-banner').getByRole('button', { name: 'Share' }).click();
  expect((await saving).suggestedFilename()).toBe('lanchess-game.png');

  await page.setViewportSize({ width: 390, height: 780 });
  const strip = page.locator('.phone-strip');
  const current = strip.locator('button.current');
  await expect(current).toHaveText('Qh4#');
  const box = (await strip.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(100, y);
  await page.mouse.down();
  await page.mouse.move(160, y, { steps: 6 });
  await page.mouse.up();
  await expect(current).toHaveText('e5');
  expect(problems).toEqual([]);
});
