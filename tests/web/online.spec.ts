import { expect, test, type Browser, type Page } from '@playwright/test';

async function open(browser: Browser, url: string, problems: string[], name: string, viewport = { width: 1360, height: 900 }) {
  const context = await browser.newContext({ viewport, baseURL: test.info().project.use.baseURL });
  await context.addInitScript(s => {
    if (!localStorage.getItem('lanchess:settings')) localStorage.setItem('lanchess:settings', JSON.stringify(s));
  }, { name, sound: false, animation: 0, keyboardInput: true });
  const page = await context.newPage();
  page.on('pageerror', e => problems.push(`page error: ${e.message}`));
  await page.goto(url);
  return page;
}

const moves = (page: Page) => page.locator('.move-flow button.move');

async function type(page: Page, move: string) {
  const input = page.getByLabel('Move input');
  await expect(input).toBeEditable();
  await input.fill(move);
  await input.press('Enter');
}

test('two devices play online with a room code, and survive a reload on both sides', async ({ browser }) => {
  const problems: string[] = [];
  const host = await open(browser, '/', problems, 'Kim');
  await host.getByLabel('I play').selectOption('white');
  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByTestId('room-code').textContent())!;
  await expect(host.getByText(`/#/online/${code}`)).toBeVisible();

  // The guest is a phone-sized screen joining by code.
  const guest = await open(browser, '/', problems, 'Lee', { width: 390, height: 844 });
  await guest.getByRole('tab', { name: 'Join game' }).click();
  await guest.getByLabel('Room code').fill(code);
  await guest.getByRole('button', { name: 'Join' }).click();
  await expect(host.locator('.player[data-color="black"]')).toContainText('Lee');

  await type(host, 'e4');
  await expect(moves(guest)).toHaveCount(1);
  await type(guest, 'e5');
  await expect(moves(host)).toHaveCount(2);
  // On a phone, chat is behind More and the game buttons behind Game.
  await guest.getByRole('button', { name: 'More', exact: true }).click();
  await guest.getByLabel('Chat message').fill('hello from the phone');
  await guest.getByRole('button', { name: 'Send' }).click();
  await expect(host.getByText('hello from the phone')).toBeVisible();
  await guest.screenshot({ path: 'test-results/web-phone-room.png' });
  await guest.getByRole('button', { name: 'More', exact: true }).click();
  await host.screenshot({ path: 'test-results/web-host-room.png' });

  const watcher = await open(browser, `/#/online/${code}/watch`, problems, 'Sam');
  await expect(moves(watcher)).toHaveCount(2);
  await watcher.close();

  await guest.reload();
  await expect(moves(guest)).toHaveCount(2);
  await type(host, 'Nf3');
  await expect(moves(guest)).toHaveCount(3);

  await host.reload();
  await expect(moves(host)).toHaveCount(3);
  await expect(guest.getByText('Connection lost')).toHaveCount(0);
  await expect(host.locator('.player[data-color="black"] .presence.on')).toBeVisible();
  await type(guest, 'Nc6');
  await expect(moves(host)).toHaveCount(4);

  // The host's miniplayer connects to the tab that is serving the room.
  const [popup] = await Promise.all([host.waitForEvent('popup'), host.getByRole('button', { name: 'Miniplayer' }).click()]);
  await expect(moves(popup)).toHaveCount(4);
  await popup.close();
  await expect(moves(host)).toHaveCount(4);
  await type(host, 'Bb5');
  await expect(moves(guest)).toHaveCount(5);

  await guest.getByRole('button', { name: 'Game', exact: true }).click();
  await guest.getByRole('button', { name: 'Resign' }).click();
  await guest.getByRole('button', { name: 'Sure?' }).click();
  await expect(host.getByTestId('result')).toBeVisible();
  await host.goto('/#/history');
  await expect(host.locator('table.games tbody tr')).toHaveCount(1);
  await host.goto('/#/profiles');
  await expect(host.getByRole('cell', { name: 'Lee', exact: true }).last()).toBeVisible();
  expect(problems).toEqual([]);
});

test('the installed website works with no network at all', async ({ browser }) => {
  const problems: string[] = [];
  const page = await open(browser, '/', problems, 'Kim');
  await page.screenshot({ path: 'test-results/web-home.png', fullPage: true });
  const manifest = await (await page.request.get('/manifest.webmanifest')).json();
  expect(manifest.icons).toHaveLength(3);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.context().setOffline(true);
  await page.reload();
  await page.goto('/#/computer');
  await page.getByRole('button', { name: 'Start game' }).click();
  await type(page, 'e4');
  await expect(moves(page)).toHaveCount(2);
  await page.goto('/#/puzzles');
  await expect(page.getByTestId('puzzle')).toBeVisible();
  await page.goto('/#/practice');
  await expect(page.getByRole('button', { name: 'Start drill' })).toBeVisible();

  const phone = await open(browser, '/', problems, 'Lee', { width: 390, height: 844 });
  await phone.screenshot({ path: 'test-results/web-phone-home.png' });
  expect(problems).toEqual([]);
});
