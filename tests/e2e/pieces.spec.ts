import { expect, test } from '@playwright/test';
import { PIECE_SETS } from '../../client/src/lib/settings';
import { GUEST, openPage } from './helpers';

test('every bundled piece set draws all twelve pieces', async ({ browser }) => {
  const page = await openPage(browser, GUEST, []);
  for (const set of PIECE_SETS) {
    const broken = await page.evaluate(async set => {
      const names = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];
      const results = await Promise.all(names.map(name => new Promise<string | null>(resolve => {
        const image = new Image();
        image.onload = () => resolve(image.naturalWidth > 0 ? null : name);
        image.onerror = () => resolve(name);
        image.src = `/pieces/${set}/${name}.svg`;
      })));
      return results.filter(Boolean);
    }, set);
    expect(broken, set).toEqual([]);
  }
  await page.goto(`${GUEST}/#/local`);
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('lanchess:settings')!);
    localStorage.setItem('lanchess:settings', JSON.stringify({ ...s, pieces: 'fantasy' }));
  });
  await page.reload();
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(800);
  await page.screenshot({ path: 'test-results/shots/fantasy.png' });
});
