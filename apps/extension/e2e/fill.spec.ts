import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { card, clickIcon, expect, findCard, HOME, LOGIN, noCard, STYLE, test } from './fixtures';

const PASSWORD = 'Fake-Passw0rd!';

test('standard login: fills the chosen account and leaves submitting to the user', async ({ ext, page }) => {
  await ext.site('https://login.example', { '/': LOGIN, '/done': HOME });
  await ext.add('https://login.example', 'ada@test.example', PASSWORD);
  await page.goto('https://login.example/');
  const frame = await card(page, 'fill');
  await expect(frame.getByText('ada@test.example')).toBeVisible();
  await frame.getByRole('button', { name: 'Fill' }).click();
  await expect(page.locator('#user')).toHaveValue('ada@test.example');
  await expect(page.locator('#pass')).toHaveValue(PASSWORD);
  await page.waitForTimeout(800);
  expect(page.url()).toBe('https://login.example/');
});

test('several accounts: the last used one comes first', async ({ ext, page }) => {
  await ext.site('https://many.example', { '/': LOGIN });
  await ext.add('https://many.example', 'one@test.example', 'Fake-One-1!');
  await ext.add('https://many.example', 'two@test.example', 'Fake-Two-2!');
  await page.goto('https://many.example/');
  await card(page, 'fill');
  await clickIcon(page, '#user');
  const menu = await card(page, 'menu');
  await menu.getByText('one@test.example').first().click();
  await expect(page.locator('#pass')).toHaveValue('Fake-One-1!');
  await page.reload();
  await expect((await card(page, 'fill')).locator('.font-display + div').first()).toHaveText('one@test.example');
  await clickIcon(page, '#user');
  await (await card(page, 'menu')).getByText('two@test.example').first().click();
  await expect(page.locator('#pass')).toHaveValue('Fake-Two-2!');
  await page.reload();
  await expect((await card(page, 'fill')).locator('.font-display + div').first()).toHaveText('two@test.example');
});

test('multi-step login across pages: the password follows on the same site only', async ({ ext, page }) => {
  const step1 = `${STYLE}<form action="/password"><h1>Sign in</h1><input id="user" type="email" autocomplete="username"><button id="next">Next</button></form>`;
  const step2 = `${STYLE}<form method="post" action="/done"><h1>Welcome</h1><input id="pass" type="password" autocomplete="current-password"><button>Sign in</button></form>`;
  await ext.site('https://steps.example', { '/': step1, '/password': step2 });
  await ext.site('https://elsewhere.example', { '/': step2 });
  await ext.add('https://steps.example', 'steps@test.example', PASSWORD);
  await page.goto('https://steps.example/');
  await (await card(page, 'fill')).getByRole('button', { name: 'Fill' }).click();
  await expect(page.locator('#user')).toHaveValue('steps@test.example');
  await page.click('#next');
  await expect(page.locator('#pass')).toHaveValue(PASSWORD);

  // The same first step, but the tab goes to another site: nothing is carried over
  await page.goto('https://steps.example/');
  await (await card(page, 'fill')).getByRole('button', { name: 'Fill' }).click();
  await expect(page.locator('#user')).toHaveValue('steps@test.example');
  await page.goto('https://elsewhere.example/');
  await page.waitForTimeout(1500);
  await expect(page.locator('#pass')).toHaveValue('');
});

test('multi-step login in one page: a password field that appears later is filled', async ({ ext, page }) => {
  await ext.site('https://spa-steps.example', {
    '/': `${STYLE}<div id="app"><h1>Sign in</h1><input id="user" type="email" autocomplete="username"><button id="next" type="button">Next</button></div>
      <script>next.onclick=()=>{history.pushState({},'','/pw');setTimeout(()=>{app.innerHTML='<h1>Welcome</h1><input id="pass" type="password" autocomplete="current-password"><button type="button">Sign in</button>'},400)}</script>`,
  });
  await ext.add('https://spa-steps.example', 'spa@test.example', PASSWORD);
  await page.goto('https://spa-steps.example/');
  await (await card(page, 'fill')).getByRole('button', { name: 'Fill' }).click();
  await expect(page.locator('#user')).toHaveValue('spa@test.example');
  await page.click('#next');
  await expect(page.locator('#pass')).toHaveValue(PASSWORD);
});

test('dynamic SPA and modal dialog: a login that opens later is found', async ({ ext, page }) => {
  await ext.site('https://modal.example', {
    '/': `${STYLE}<button id="open">Log in</button><script>open_=()=>{const d=document.createElement('dialog');d.innerHTML='<h2>Sign in</h2><input id="user" name="username"><input id="pass" type="password" name="password"><button type="button">Sign in</button>';document.body.append(d);d.showModal()};document.getElementById('open').onclick=open_</script>`,
  });
  await ext.add('https://modal.example', 'modal-user', PASSWORD);
  await page.goto('https://modal.example/');
  await noCard(page, 'fill', 1000);
  await page.click('#open');
  await (await card(page, 'fill')).getByRole('button', { name: 'Fill' }).click();
  await expect(page.locator('#user')).toHaveValue('modal-user');
  await expect(page.locator('#pass')).toHaveValue(PASSWORD);
});

test('open shadow DOM: fields inside a web component are filled', async ({ ext, page }) => {
  await ext.site('https://shadow.example', {
    '/': `${STYLE}<x-login></x-login><script>customElements.define('x-login',class extends HTMLElement{connectedCallback(){this.attachShadow({mode:'open'}).innerHTML='<form><h1>Sign in</h1><input id="user" name="username"><input id="pass" type="password"><button>Sign in</button></form>'}})</script>`,
  });
  await ext.add('https://shadow.example', 'shadow-user', PASSWORD);
  await page.goto('https://shadow.example/');
  await (await card(page, 'fill')).getByRole('button', { name: 'Fill' }).click();
  await expect(page.locator('#user')).toHaveValue('shadow-user');
  await expect(page.locator('#pass')).toHaveValue(PASSWORD);
});

test('React controlled inputs: the filled values reach the component state', async ({ ext, page }) => {
  const app = await build({
    stdin: {
      contents: `import { createElement as h, useState } from 'react'; import { createRoot } from 'react-dom/client';
        function Login() { const [user, setUser] = useState(''); const [pass, setPass] = useState('');
          return h('form', null, h('h1', null, 'Sign in'), h('input', { id: 'user', name: 'username', value: user, onChange: (e) => setUser(e.target.value) }),
            h('input', { id: 'pass', type: 'password', value: pass, onChange: (e) => setPass(e.target.value) }), h('button', { disabled: !user || !pass }, 'Sign in'), h('output', null, user + ':' + pass.length)); }
        createRoot(document.getElementById('root')).render(h(Login));`,
      resolveDir: fileURLToPath(new URL('..', import.meta.url)),
    },
    bundle: true, write: false, minify: true, define: { 'process.env.NODE_ENV': '"production"' },
  });
  await ext.site('https://react.example', { '/': `${STYLE}<div id="root"></div><script>${app.outputFiles[0]!.text.replaceAll('</script', '<\\/script')}</script>` });
  await ext.add('https://react.example', 'react@test.example', PASSWORD);
  await page.goto('https://react.example/');
  await (await card(page, 'fill')).getByRole('button', { name: 'Fill' }).click();
  await expect(page.locator('output')).toHaveText(`react@test.example:${PASSWORD.length}`);
  await expect(page.locator('#pass')).toHaveValue(PASSWORD);
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeEnabled();
});

test('fake and hidden inputs stay empty', async ({ ext, page }) => {
  await ext.site('https://traps.example', {
    '/': `${STYLE}<form><h1>Sign in</h1><input id="user" name="username"><input id="pass" type="password">
      <input class="trap" type="password" name="password2" style="opacity:0"><input class="trap" type="password" style="position:absolute;left:-9999px">
      <input class="trap" type="password" style="display:none"><input class="trap" name="email" style="width:1px;height:1px"><fieldset disabled><input class="trap" type="password"></fieldset><input class="trap" name="website_url" placeholder="Leave this field empty"><button>Sign in</button></form>`,
  });
  await ext.add('https://traps.example', 'trap-user', PASSWORD);
  await page.goto('https://traps.example/');
  await (await card(page, 'fill')).getByRole('button', { name: 'Fill' }).click();
  await expect(page.locator('#pass')).toHaveValue(PASSWORD);
  expect(await page.locator('.trap').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value).join(''))).toBe('');
});

test('custom fields fill the extra field with the same name', async ({ ext, page }) => {
  await ext.site('https://custom.example', {
    '/': `${STYLE}<form><h1>Sign in</h1><label>Company ID <input id="company" name="tenant"></label><input id="user" name="username"><input id="pass" type="password"><button>Sign in</button></form>`,
  });
  await ext.add('https://custom.example', 'custom-user', PASSWORD, { customFields: [{ name: 'Company ID', value: 'ACME-42', hidden: false }] });
  await page.goto('https://custom.example/');
  await (await card(page, 'fill')).getByRole('button', { name: 'Fill' }).click();
  await expect(page.locator('#company')).toHaveValue('ACME-42');
  await expect(page.locator('#pass')).toHaveValue(PASSWORD);
});

test('Google-like sign-in: no form tag, a hidden captcha button, "Next" outside the section', async ({ ext, page }) => {
  const step = (field: string, helper: string) => `<main><h1>Sign in</h1><div><section><div>${field}<button type="button">${helper}</button></div>
    <div style="display:none"><button type="button">Listen and type the numbers you hear</button><input name="ca" aria-label="Type the text you hear or see"></div></section></div>
    <div><button type="button" id="next">Next</button><button type="button">Create account</button></div></main>`;
  const first = step('<input id="user" name="identifier" autocomplete="username webauthn" aria-label="Email or phone"><input type="password" name="hiddenPassword" tabindex="-1" aria-hidden="true">', 'Forgot email?');
  const second = step('<input id="pass" type="password" name="Passwd" autocomplete="current-password" aria-label="Enter your password">', 'Forgot password?');
  await ext.site('https://goog.example', { '/': `${STYLE}<div id="app">${first}</div><template id="t">${second}</template><script>next.onclick=()=>setTimeout(()=>{app.innerHTML=t.innerHTML},400)</script>`, '/pw': `${STYLE}${second}` });
  await ext.add('https://goog.example', 'goog@test.example', PASSWORD);
  await page.goto('https://goog.example/');
  await (await card(page, 'fill')).getByRole('button', { name: 'Fill' }).click();
  await expect(page.locator('#user')).toHaveValue('goog@test.example');
  await page.click('#next');
  await expect(page.locator('#pass')).toHaveValue(PASSWORD);
  // The password step on its own, without a first step to follow
  await page.goto('https://goog.example/pw');
  await (await card(page, 'fill')).getByRole('button', { name: 'Fill' }).click();
  await expect(page.locator('#pass')).toHaveValue(PASSWORD);
});

test('the icon is only in the focused field, and stays while its menu is open', async ({ ext, page }) => {
  await ext.site('https://icon.example', { '/': LOGIN });
  await page.goto('https://icon.example/');
  const hit = (id: string) => page.evaluate((sel) => {
    const r = document.querySelector(sel)!.getBoundingClientRect();
    return document.elementFromPoint(r.right - 18, r.top + r.height / 2)?.tagName;
  }, id);
  await page.waitForTimeout(800);
  expect([await hit('#user'), await hit('#pass')]).toEqual(['INPUT', 'INPUT']);
  await page.focus('#user');
  await expect.poll(() => hit('#user')).toBe('DIV');
  await page.focus('#pass');
  await expect.poll(async () => [await hit('#user'), await hit('#pass')]).toEqual(['INPUT', 'DIV']);
  await clickIcon(page, '#pass');
  const menu = await card(page, 'menu');
  await menu.getByRole('button', { name: 'New entry' }).click();
  await menu.locator('input[name=username]').focus();
  await page.waitForTimeout(500);
  expect(await hit('#pass')).toBe('DIV');
  await page.mouse.click(5, 5);
  await expect.poll(() => hit('#pass')).toBe('INPUT');
});

test('menu: a new entry is saved once and filled, also under a strict CSP', async ({ ext, page }) => {
  await ext.site('https://new.example', { '/': { body: LOGIN.replace(STYLE, ''), headers: { 'content-security-policy': "default-src 'none'; form-action 'self'" } } });
  await page.goto('https://new.example/');
  await clickIcon(page, '#user');
  const menu = await card(page, 'menu');
  await menu.getByRole('button', { name: 'New entry' }).click();
  await menu.locator('input[name=username]').fill('new-user');
  await menu.locator('input[name=password]').fill('Fake-New-1!');
  await menu.getByRole('button', { name: 'Save' }).dblclick();
  await expect(page.locator('#pass')).toHaveValue('Fake-New-1!');
  await expect(page.locator('#user')).toHaveValue('new-user');
  expect((await ext.of('new.example')).map((e) => [e.username, e.password])).toEqual([['new-user', 'Fake-New-1!']]);
});

test('sign-up: the generator fills both password fields', async ({ ext, page }) => {
  await ext.site('https://signup.example', {
    '/': `${STYLE}<form><h1>Create account</h1><input id="user" type="email" name="email"><input id="p1" type="password" autocomplete="new-password"><input id="p2" type="password" autocomplete="new-password" name="confirm"><button>Create account</button></form>`,
  });
  await page.goto('https://signup.example/');
  await page.click('#p1');
  await (await card(page, 'generate')).locator('code').click();
  await expect(page.locator('#p1')).not.toHaveValue('');
  expect(await page.inputValue('#p2')).toBe(await page.inputValue('#p1'));
  expect((await page.inputValue('#p1')).length).toBe(20);
});

test('URL rules: a login limited to a path is not offered elsewhere on the host', async ({ ext, page }) => {
  await ext.site('https://paths.example', { '/team/login': LOGIN, '/other': LOGIN });
  await ext.add('https://paths.example/team', 'team-user', PASSWORD, { matchMode: 'prefix' });
  await page.goto('https://paths.example/other');
  await noCard(page, 'fill', 1500);
  await page.goto('https://paths.example/team/login');
  await expect((await card(page, 'fill')).getByText('team-user')).toBeVisible();
  expect(findCard(page, 'menu')).toBeUndefined();
});

test('two-factor code: the card fills six separate boxes', async ({ ext, page }) => {
  await ext.site('https://otp.example', { '/': `${STYLE}<form><h1>Two-factor authentication</h1><div class="otp" style="display:flex">${'<input maxlength="1" inputmode="numeric" style="width:36px">'.repeat(6)}</div><button>Verify</button></form>` });
  await ext.add('https://otp.example', 'otp-user', PASSWORD, { totp: { secret: 'JBSWY3DPEHPK3PXP', algorithm: 'SHA1', digits: 6, period: 30 } });
  await page.goto('https://otp.example/');
  await (await card(page, 'otp')).locator('button', { hasText: 'Fill' }).click();
  await expect.poll(() => page.locator('.otp input').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value).join(''))).toMatch(/^\d{6}$/);
});

test('passkeys still work: create one, then sign in with it', async ({ ext, page }) => {
  await ext.site('https://passkey.example', { '/': HOME });
  await page.goto('https://passkey.example/');
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const bytes = new Uint8Array(32).fill(7);
    void navigator.credentials
      .create({ publicKey: { rp: { name: 'Passkey test' }, user: { id: bytes, name: 'pk@test.example', displayName: 'PK' }, challenge: bytes, pubKeyCredParams: [{ type: 'public-key', alg: -7 }] } })
      .then((c) => (document.title = `created:${c?.type}`), (e) => (document.title = `error:${e.name}`));
  });
  await (await card(page, 'passkey')).locator('button.btn-primary').click();
  await expect(page).toHaveTitle('created:public-key');
  await expect.poll(() => findCard(page, 'passkey')).toBeUndefined();
  await page.evaluate(() => {
    void navigator.credentials.get({ publicKey: { challenge: new Uint8Array(32).fill(9) } }).then((c) => (document.title = `got:${c?.type}`), (e) => (document.title = `error:${e.name}`));
  });
  await (await card(page, 'passkey')).locator('button.btn-primary').click();
  await expect(page).toHaveTitle('got:public-key');
});
