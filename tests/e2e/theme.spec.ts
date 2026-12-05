import { expect, test } from '@playwright/test';
import { click, HOST, openPage } from './helpers';

test('the light and dark switch persists and reaches the miniplayer', async ({ browser }) => {
  const problems: string[] = [];
  const page = await openPage(browser, `${HOST}/#/local`, problems, { theme: 'dark' });
  const html = page.locator('html');
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');

  await page.getByRole('button', { name: 'Start game' }).click();
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Miniplayer' }).click()]);
  await popup.setViewportSize({ width: 440, height: 440 });
  await expect(popup.locator('html')).toHaveAttribute('data-theme', 'light');
  await click(popup, 'e2', 'e4');
  await expect(popup.locator('.move-flow button.move')).toHaveCount(1);
  await popup.screenshot({ path: 'test-results/ui-mini-light.png' });
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await expect(popup.locator('html')).toHaveAttribute('data-theme', 'dark');
  await popup.close();
  await page.screenshot({ path: 'test-results/ui-local-dark.png' });
  await page.getByRole('button', { name: 'Switch to light mode' }).click();
  await page.screenshot({ path: 'test-results/ui-local-light.png' });
  await page.goto(`${HOST}/#/`);
  await page.screenshot({ path: 'test-results/ui-home-light.png', fullPage: true });
  await page.getByRole('button', { name: 'Switch to dark mode' }).click();
  await page.screenshot({ path: 'test-results/ui-home-dark.png', fullPage: true });
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.goto(`${HOST}/#/settings`);
  await page.screenshot({ path: 'test-results/ui-settings-narrow.png' });
  expect(problems).toEqual([]);
});
