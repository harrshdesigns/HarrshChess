import { expect, test } from '@playwright/test';

// Many mobile networks allow no direct connection between two phones: online play must not need one.
test('two devices join without any direct connection between them', async ({ browser }) => {
  const open = async (name: string) => {
    const context = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    await context.addInitScript(s => {
      localStorage.setItem('lanchess:settings', JSON.stringify(s));
      // Direct connections are not to be had here at all.
      Object.defineProperty(window, 'RTCPeerConnection', { value: undefined });
    }, { name, sound: false });
    const page = await context.newPage();
    await page.goto('/');
    return page;
  };
  const host = await open('Kim');
  await host.getByRole('button', { name: 'Create room' }).click();
  const code = (await host.getByTestId('room-code').textContent())!;
  const guest = await open('Lee');
  await guest.goto(`${test.info().project.use.baseURL}/#/online/${code}`);
  await expect(host.locator('.player').filter({ hasText: 'Lee' })).toBeVisible();
});
