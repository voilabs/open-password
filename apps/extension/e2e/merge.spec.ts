import type { Page } from '@playwright/test';
import type { PasskeyCredential } from '../../../src/core/types';
import { expect, test, type Extension } from './fixtures';

const passkey = (id: string, rpId: string, userName: string, userHandle = 'dXNlcg'): PasskeyCredential => ({
  credentialId: id, rpId, rpName: rpId, userHandle, userName, userDisplayName: userName, privateKey: 'ZmFrZQ', alg: -7, createdAt: '2026-01-01T00:00:00.000Z',
});
async function openPopup(ext: Extension, page: Page): Promise<void> {
  await page.setViewportSize({ width: 780, height: 580 });
  // The background answers the popup only outside a tab, so here its requests go through the options page
  await page.exposeFunction('viaOptions', (m: unknown) => ext.console.evaluate((x) => chrome.runtime.sendMessage(x), m));
  await page.addInitScript(() => {
    chrome.runtime.sendMessage = (window as unknown as { viaOptions: typeof chrome.runtime.sendMessage }).viaOptions;
  });
  await page.goto(new URL('/src/popup/index.html', ext.console.url()).href);
}
const shot = (page: Page, name: string) => (process.env.SHOTS ? page.waitForTimeout(500).then(() => page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })) : null);

test('merging from the security pane: same passkey account, unnamed passkeys, exact copies', async ({ ext, page }) => {
  // The same account: the login's e-mail is the passkey's account name
  await ext.add('https://sure.example', 'sure@test.example', 'Fake-Sure-1!', { title: 'Sure' });
  await ext.add('https://sure.example', '', '', { title: 'Sure passkey', passkeys: [passkey('s1', 'sure.example', 'Sure@test.example')] });
  // Nothing names the account of these passkeys
  await ext.add('https://maybe.example', 'maybe-user', 'Fake-Maybe-1!', { title: 'Maybe' });
  await ext.add('https://maybe.example', '', '', { title: 'Maybe key 1', passkeys: [passkey('m1', 'maybe.example', '')] });
  await ext.add('https://maybe.example', '', '', { title: 'Maybe key 2', passkeys: [passkey('m2', 'maybe.example', '')] });
  // The same note imported three times
  for (let i = 0; i < 3; i++) await ext.add('', '', 'fake-wifi', { title: 'Home Wi-Fi', urls: [] });

  await openPopup(ext, page);
  await page.getByRole('button', { name: 'Security' }).click();
  await expect(page.getByText('Duplicate logins (2)')).toBeVisible();
  await expect(page.getByText('Possibly the same account (1)')).toBeVisible();
  await shot(page, 'merge-1');

  const maybe = page.locator('div.rounded-xl', { has: page.getByRole('checkbox', { name: /Maybe key 1/ }) }).last();
  await expect(maybe.getByRole('checkbox', { checked: true })).toHaveCount(3);
  await maybe.getByRole('checkbox', { name: /Maybe key 2/ }).click();
  await maybe.scrollIntoViewIfNeeded();
  await shot(page, 'merge-2');
  await maybe.getByRole('button', { name: 'Merge', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Merge' }).click();
  await expect.poll(async () => (await ext.of('maybe.example')).map((e) => `${e.title}:${e.username}:${e.passkeys?.map((p) => p.credentialId) ?? ''}`).sort()).toEqual(['Maybe key 2::m2', 'Maybe:maybe-user:m1']);

  for (const title of ['Home Wi-Fi', 'Sure']) {
    const group = page.getByRole('radiogroup').filter({ hasText: title }).locator('..');
    await group.getByRole('button', { name: 'Merge', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Merge' }).click();
    await expect.poll(async () => (await ext.entries()).filter((e) => e.title.startsWith(title)).length).toBe(1);
  }
  expect((await ext.of('sure.example'))[0]?.passkeys).toHaveLength(1);
});

test('merging from an entry\'s menu: choose among the entries of the site', async ({ ext, page }) => {
  await ext.add('https://pick.example', 'pick-a', 'Fake-A-1!', { title: 'Pick A', passkeys: [passkey('a', 'pick.example', 'a', 'dXNlci1h')] });
  await ext.add('https://pick.example', 'pick-b', 'Fake-B-1!', { title: 'Pick B', passkeys: [passkey('b', 'pick.example', 'b', 'dXNlci1i')] });
  await ext.add('https://pick.example', 'pick-c', 'Fake-C-1!', { title: 'Pick C' });
  await ext.add('https://alone.example', 'alone', 'Fake-Alone-1!', { title: 'Alone' });
  await openPopup(ext, page);
  await page.getByText('Alone', { exact: true }).first().click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Edit' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Merge' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.getByText('Pick A', { exact: true }).first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Merge' }).click();
  const dialog = page.getByRole('dialog');
  const merge = dialog.getByRole('button', { name: 'Merge', exact: true });
  await expect(merge).toBeDisabled();
  await dialog.getByRole('checkbox', { name: /Pick B/ }).click();
  await expect(dialog.getByRole('alert')).toContainText('different users');
  await dialog.getByRole('button', { name: 'Keep this entry' }).last().click();
  await shot(page, 'merge-3');
  const kept = (await dialog.getByRole('button', { pressed: true }).locator('..').getByRole('checkbox').textContent())!.includes('Pick A') ? 'A' : 'B';
  await merge.click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await ext.of('pick.example')).map((e) => e.title).sort()).toEqual([`Pick ${kept}`, 'Pick C']);
  const entry = (await ext.of('pick.example')).find((e) => e.title === `Pick ${kept}`)!;
  expect([entry.password, entry.passwordHistory?.length, entry.passkeys?.length]).toEqual([`Fake-${kept}-1!`, 1, 2]);
});
