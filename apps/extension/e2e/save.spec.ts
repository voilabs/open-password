import { card, expect, HOME, LOGIN, noCard, STYLE, test } from './fixtures';
import type { Page } from '@playwright/test';

async function signIn(page: Page, user: string, password: string): Promise<void> {
  await page.fill('#user', user);
  await page.fill('#pass', password);
  await page.click('#go');
}

test('a new account is offered after a successful sign-in, and saved only on approval', async ({ ext, page }) => {
  await ext.site('https://fresh.example', { '/': LOGIN, '/done': HOME });
  await page.goto('https://fresh.example/');
  await signIn(page, 'fresh@test.example', 'Fake-Fresh-1!');
  const save = await card(page, 'save');
  expect(await ext.of('fresh.example')).toEqual([]);
  await save.getByRole('button', { name: 'Save', exact: true }).dblclick();
  await expect.poll(async () => (await ext.of('fresh.example')).map((e) => [e.email, e.password])).toEqual([['fresh@test.example', 'Fake-Fresh-1!']]);

  // The same account with the same password: nothing to ask
  await page.goto('https://fresh.example/');
  await signIn(page, 'fresh@test.example', 'Fake-Fresh-1!');
  await page.waitForURL('**/done');
  await noCard(page, 'save');
  expect(await ext.of('fresh.example')).toHaveLength(1);
});

test('"Not now" saves nothing and is not asked again for the same values', async ({ ext, page }) => {
  await ext.site('https://later.example', { '/': LOGIN, '/done': HOME });
  await page.goto('https://later.example/');
  await signIn(page, 'later@test.example', 'Fake-Later-1!');
  await (await card(page, 'save')).getByRole('button', { name: 'Not now' }).click();
  await page.goto('https://later.example/');
  await signIn(page, 'later@test.example', 'Fake-Later-1!');
  await page.waitForURL('**/done');
  await noCard(page, 'save');
  expect(await ext.of('later.example')).toEqual([]);
});

test('a changed password updates the existing entry instead of adding a second one', async ({ ext, page }) => {
  await ext.site('https://update.example', { '/': LOGIN, '/done': HOME });
  await ext.add('https://update.example', 'update@test.example', 'Fake-Old-1!');
  await page.goto('https://update.example/');
  await signIn(page, 'update@test.example', 'Fake-New-2!');
  await (await card(page, 'save')).getByRole('button', { name: 'Update', exact: true }).click();
  await expect.poll(async () => (await ext.of('update.example')).map((e) => [e.username, e.password])).toEqual([['update@test.example', 'Fake-New-2!']]);
});

test('failed sign-in: page reload with an error', async ({ ext, page }) => {
  await ext.site('https://wrong.example', { '/': LOGIN, '/done': `${LOGIN}<p role="alert">Incorrect password</p>` });
  await page.goto('https://wrong.example/');
  await signIn(page, 'wrong@test.example', 'Fake-Wrong-1!');
  await page.waitForURL('**/done');
  await noCard(page, 'save');
});

const AJAX = (onSubmit: string): string => `${LOGIN}<div id="msg" role="alert"></div><script>document.querySelector('form').onsubmit=(e)=>{e.preventDefault();setTimeout(()=>{${onSubmit}},300)}</script>`;

test('failed sign-in without a page load, then a correct one', async ({ ext, page }) => {
  await ext.site('https://ajax.example', {
    '/': AJAX(`if(pass.value.includes('Good')){history.pushState({},'','/home');document.body.innerHTML='<h1>Dashboard</h1>'}else msg.textContent='Wrong e-mail or password'`),
  });
  await page.goto('https://ajax.example/');
  await signIn(page, 'ajax@test.example', 'Fake-Bad-1!');
  await expect(page.locator('#msg')).toHaveText(/Wrong/);
  await noCard(page, 'save', 2500);
  await signIn(page, 'ajax@test.example', 'Fake-Good-1!');
  await (await card(page, 'save')).getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => (await ext.of('ajax.example')).map((e) => e.password)).toEqual(['Fake-Good-1!']);
});

test('a click that changes nothing is not a success', async ({ ext, page }) => {
  await ext.site('https://nothing.example', { '/': AJAX('') });
  await page.goto('https://nothing.example/');
  await signIn(page, 'nothing@test.example', 'Fake-Nothing-1!');
  await noCard(page, 'save', 4000);
});

test('sign-up offers to create an entry', async ({ ext, page }) => {
  await ext.site('https://join.example', {
    '/': `${STYLE}<form method="post" action="/done"><h1>Create account</h1><input id="user" type="email" name="email"><input id="p1" type="password" autocomplete="new-password"><input id="p2" type="password" autocomplete="new-password"><button id="go">Create account</button></form>`,
    '/done': HOME,
  });
  await page.goto('https://join.example/');
  await page.fill('#user', 'join@test.example');
  await page.fill('#p1', 'Fake-Join-1!');
  await page.fill('#p2', 'Fake-Join-1!');
  await page.keyboard.press('Escape');
  await page.locator('#p2').press('Enter');
  await (await card(page, 'save')).getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => (await ext.of('join.example')).map((e) => [e.email, e.password])).toEqual([['join@test.example', 'Fake-Join-1!']]);
});

test('password change: the old password tells which account is updated', async ({ ext, page }) => {
  await ext.site('https://change.example', {
    '/': `${STYLE}<form method="post" action="/done"><h1>Change password</h1><input id="old" type="password" autocomplete="current-password"><input id="p1" type="password" autocomplete="new-password"><input id="p2" type="password" autocomplete="new-password"><button id="go">Change password</button></form>`,
    '/done': `${STYLE}<p role="status">Your password was changed</p>`,
  });
  await ext.add('https://change.example', 'first', 'Fake-First-1!');
  await ext.add('https://change.example', 'second', 'Fake-Second-1!');
  await page.goto('https://change.example/');
  await page.fill('#old', 'Fake-Second-1!');
  await page.fill('#p1', 'Fake-Second-2!');
  await page.fill('#p2', 'Fake-Second-2!');
  await page.locator('#p2').press('Enter');
  await (await card(page, 'save')).getByRole('button', { name: 'Update', exact: true }).click();
  await expect
    .poll(async () => (await ext.of('change.example')).map((e) => `${e.username}:${e.password}`).sort())
    .toEqual(['first:Fake-First-1!', 'second:Fake-Second-2!']);
});

test('multi-step sign-in: the account name of the first page is saved with the password of the second', async ({ ext, page }) => {
  await ext.site('https://twopage.example', {
    '/': `${STYLE}<form action="/password"><h1>Sign in</h1><input id="user" type="email" autocomplete="username"><button id="next">Next</button></form>`,
    '/password': `${STYLE}<form method="post" action="/done"><h1>Welcome</h1><input id="pass" type="password" autocomplete="current-password"><button id="go">Sign in</button></form>`,
    '/done': HOME,
  });
  await page.goto('https://twopage.example/');
  await page.fill('#user', 'two@test.example');
  await page.click('#next');
  await page.fill('#pass', 'Fake-TwoPage-1!');
  await page.click('#go');
  await (await card(page, 'save')).getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => (await ext.of('twopage.example')).map((e) => [e.email, e.password])).toEqual([['two@test.example', 'Fake-TwoPage-1!']]);
});
