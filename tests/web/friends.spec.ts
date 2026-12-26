import { expect, test, type Browser } from '@playwright/test';

async function open(browser: Browser, name: string, viewport: { width: number; height: number }, problems: string[]) {
  const context = await browser.newContext({ viewport, baseURL: test.info().project.use.baseURL });
  await context.addInitScript(s => {
    if (!localStorage.getItem('lanchess:settings')) localStorage.setItem('lanchess:settings', JSON.stringify(s));
  }, { name, sound: false, animation: 0 });
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  await page.goto('/#/profiles');
  return page;
}

test('a friend is challenged by code, declines once, then accepts and both are in the game', async ({ browser }) => {
  const problems: string[] = [];
  const kim = await open(browser, 'Kim', { width: 1360, height: 900 }, problems);
  const lee = await open(browser, 'Lee', { width: 390, height: 780 }, problems);

  await lee.getByRole('tab', { name: 'Friends' }).click();
  await lee.getByRole('button', { name: 'Turn on challenges' }).click();
  await expect(lee.getByTestId('friend-status')).toContainText('can challenge you');
  const code = (await lee.getByTestId('friend-code').textContent())!;
  // Lee is somewhere else in the app when the challenge arrives.
  await lee.goto(`${test.info().project.use.baseURL}/#/`);

  await kim.getByRole('button', { name: 'Turn on challenges' }).click();
  await kim.getByLabel('Friend’s name').fill('Lee');
  await kim.getByLabel('Friend code').fill(code.toLowerCase());
  await kim.getByRole('button', { name: 'Add friend' }).click();

  const asked = lee.getByRole('alertdialog', { name: 'Challenge' });
  await kim.getByRole('button', { name: 'Challenge', exact: true }).click();
  await expect(asked).toContainText('Kim challenges you');
  await asked.getByRole('button', { name: 'Decline' }).click();
  await expect(kim.getByRole('status')).toContainText('declined');

  await kim.goto(`${test.info().project.use.baseURL}/#/profiles`);
  await kim.getByRole('button', { name: 'Challenge', exact: true }).click();
  await asked.getByRole('button', { name: 'Accept' }).click();
  await expect(lee).toHaveURL(/#\/online\/[A-Z0-9]{6}/);
  await expect(kim.locator('.player').filter({ hasText: 'Lee' })).toBeVisible();
  expect(problems).toEqual([]);
});
