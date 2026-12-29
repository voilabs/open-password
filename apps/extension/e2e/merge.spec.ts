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
/** The suggestion that holds an entry with this title */
const cardOf = (page: Page, title: string) => page.locator('div.rounded-xl', { has: page.getByRole('checkbox', { name: new RegExp(title) }) }).last();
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

  const maybe = cardOf(page, 'Maybe key 1');
  await expect(maybe.getByRole('checkbox', { checked: true })).toHaveCount(3);
  await maybe.getByRole('checkbox', { name: /Maybe key 2/ }).click();
  await maybe.scrollIntoViewIfNeeded();
  await shot(page, 'merge-2');
  await maybe.getByRole('button', { name: 'Merge', exact: true }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Merge' }).click();
  await expect.poll(async () => (await ext.of('maybe.example')).map((e) => `${e.title}:${e.username}:${e.passkeys?.map((p) => p.credentialId) ?? ''}`).sort()).toEqual(['Maybe key 2::m2', 'Maybe:maybe-user:m1']);

  for (const title of ['Home Wi-Fi', 'Sure']) {
    const group = cardOf(page, title);
    await expect(group.getByRole('checkbox', { checked: true })).toHaveCount(title === 'Sure' ? 2 : 3);
    await group.getByRole('button', { name: 'Merge', exact: true }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Merge' }).click();
    await expect.poll(async () => (await ext.entries()).filter((e) => e.title.startsWith(title)).length).toBe(1);
  }
  expect((await ext.of('sure.example'))[0]?.passkeys).toHaveLength(1);
});

test('merge suggestions in the settings: prepared, by last use or last change, all at once', async ({ ext, page }) => {
  // Tests of one worker share a vault, and this one counts every suggestion
  for (const e of await ext.entries()) await ext.send('deleteEntry', { id: e.id });
  const pair = async (name: string) => {
    const first = await ext.add(`https://${name}.example`, `${name}@test.example`, 'Fake-Old-1!', { title: `${name} old` });
    await new Promise((r) => setTimeout(r, 5));
    const second = await ext.add(`https://${name}.example`, `${name}@test.example`, 'Fake-New-1!', { title: `${name} new` });
    return { first, second };
  };
  const [usedOne, byHand, left] = [await pair('used'), await pair('hand'), await pair('left')];
  // As when the popup copies the password
  await ext.send('entryUsed', { id: usedOne.first.id });
  await ext.send('entryUsed', { id: 'not-an-entry' });
  const { lastUsed } = await ext.send<{ lastUsed: Record<string, number> }>('bootstrap');
  expect(lastUsed[usedOne.first.id]).toEqual(expect.any(Number));
  expect(lastUsed).not.toHaveProperty('not-an-entry');

  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto(ext.console.url());
  await page.getByRole('tab', { name: /^Security/ }).click();
  const kept = (name: string) => cardOf(page, `${name} old`).getByRole('button', { pressed: true }).locator('..');
  await expect(cardOf(page, 'used old').getByText('no record on this device')).toHaveCount(1);
  await expect(kept('used')).toContainText('used old');
  await expect(kept('hand')).toContainText('hand new');
  await page.getByRole('radio', { name: 'Last changed' }).click();
  await expect(kept('used')).toContainText('used new');
  await page.getByRole('radio', { name: 'Last used' }).click();

  await cardOf(page, 'hand old').getByRole('button', { name: 'Keep this entry' }).first().click();
  await cardOf(page, 'hand old').getByRole('button', { name: 'Keep this entry' }).last().click();
  const picked = (await kept('hand').textContent())!.includes('hand old') ? byHand.first : byHand.second;
  await shot(page, 'merge-settings');
  // An unticked group stays out of "merge all"
  await cardOf(page, 'left old').getByRole('checkbox', { name: /left old/ }).click();
  await page.getByRole('button', { name: 'Merge all (2)' }).click();
  await shot(page, 'merge-settings-confirm');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Merge' }).click();
  await expect.poll(async () => (await ext.of('used.example')).map((e) => e.id)).toEqual([usedOne.first.id]);
  await expect.poll(async () => (await ext.of('hand.example')).map((e) => e.id)).toEqual([picked.id]);
  expect((await ext.of('used.example'))[0]).toMatchObject({ password: 'Fake-Old-1!', passwordHistory: [{ password: 'Fake-New-1!' }] });
  expect(await ext.of('left.example')).toHaveLength(2);
  for (const e of [left.first, left.second]) await ext.send('deleteEntry', { id: e.id });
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
