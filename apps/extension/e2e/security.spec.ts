import { card, clickIcon, expect, findCard, HOME, LOGIN, MASTER, noCard, STYLE, test } from './fixtures';

const PASSWORD = 'Fake-Secret-1!';

test('cross-origin iframe: an embedded login never gets a card or values', async ({ ext, page }) => {
  await ext.site('https://bank.example', { '/': LOGIN });
  await ext.site('https://evil.example', { '/': `${STYLE}<iframe id="f" src="https://bank.example/" width="600" height="600"></iframe>` });
  await ext.add('https://bank.example', 'bank-user', PASSWORD);
  await page.goto('https://evil.example/');
  await noCard(page, 'fill');
  await expect(page.frameLocator('#f').locator('#pass')).toHaveValue('');
});

test('cross-origin iframe: an attacker framed by the bank gets nothing when the bank is filled', async ({ ext, page }) => {
  await ext.site('https://ads.example', { '/': LOGIN });
  await ext.site('https://host.example', { '/': `${LOGIN}<iframe id="f" src="https://ads.example/" width="600" height="500"></iframe>` });
  await ext.add('https://host.example', 'host-user', PASSWORD);
  await page.goto('https://host.example/');
  await (await card(page, 'fill')).getByRole('button', { name: 'Fill' }).click();
  await expect(page.locator('#pass')).toHaveValue(PASSWORD);
  await expect(page.frameLocator('#f').locator('#pass')).toHaveValue('');
});

test('same-origin iframe: a trusted embedded login is filled', async ({ ext, page }) => {
  await ext.site('https://framed.example', { '/': `${STYLE}<iframe id="f" src="/login" width="600" height="600"></iframe>`, '/login': LOGIN });
  await ext.add('https://framed.example', 'framed-user', PASSWORD);
  await page.goto('https://framed.example/');
  await (await card(page, 'fill')).getByRole('button', { name: 'Fill' }).click();
  await expect(page.frameLocator('#f').locator('#pass')).toHaveValue(PASSWORD);
});

test('look-alike domains: a warning instead of the account', async ({ ext, page }) => {
  await ext.add('https://acmebank.example', 'acme-user', PASSWORD);
  // Cyrillic "а", "rn" for "m", and the real name as a subdomain
  for (const url of ['https://acmeb\u0430nk.example', 'https://acrnebank.example', 'https://acmebank.example.verify-login.example']) {
    const { origin } = new URL(url);
    await ext.site(origin, { '/': LOGIN });
    await page.goto(`${origin}/`);
    const menu = await card(page, 'menu');
    await expect(menu.getByRole('alert')).toContainText('acmebank.example');
    await expect(menu.getByText('acme-user')).toHaveCount(0);
    expect(findCard(page, 'fill')).toBeUndefined();
    await expect(page.locator('#pass')).toHaveValue('');
  }
});

test('an unrelated site gets no card and no warning', async ({ ext, page }) => {
  await ext.site('https://unrelated.example', { '/': LOGIN });
  await page.goto('https://unrelated.example/');
  await noCard(page, 'fill', 1500);
  expect(findCard(page, 'menu')).toBeUndefined();
});

test('clickjacking: a click on a card the page made invisible fills nothing', async ({ ext, page }) => {
  await ext.site('https://jack.example', { '/': LOGIN });
  await ext.add('https://jack.example', 'jack-user', PASSWORD);
  await page.goto('https://jack.example/');
  const frame = await card(page, 'fill');
  await page.evaluate(() => (document.documentElement.style.opacity = '0.01'));
  await frame.getByRole('button', { name: 'Fill' }).click({ force: true });
  await page.waitForTimeout(700);
  await expect(page.locator('#pass')).toHaveValue('');
});

test('the page cannot reach the card, the extension or the messages', async ({ ext, page }) => {
  await ext.site('https://nosy.example', { '/': LOGIN });
  await ext.add('https://nosy.example', 'nosy-user', PASSWORD);
  await page.addInitScript(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    window.addEventListener('message', (e) => seen.push(JSON.stringify(e.data)));
  });
  await page.goto('https://nosy.example/');
  await card(page, 'fill');
  const leak = await page.evaluate(() => ({
    roots: [...document.documentElement.children].filter((e) => e.shadowRoot).length,
    html: document.documentElement.outerHTML,
    messages: (window as unknown as { seen: string[] }).seen.join(),
    runtime: typeof (window as unknown as { chrome?: { runtime?: unknown } }).chrome?.runtime,
  }));
  expect(leak.roots).toBe(0);
  expect(leak.html + leak.messages).not.toContain('nosy-user');
  expect(leak.html + leak.messages).not.toContain(PASSWORD);
  expect(leak.runtime).toBe('undefined');
});

test('nothing secret is logged or left in unencrypted storage', async ({ ext, page }) => {
  const logs: string[] = [];
  page.on('console', (m) => logs.push(m.text()));
  ext.context.serviceWorkers()[0]?.on('console', (m) => logs.push(m.text()));
  await ext.site('https://quiet.example', { '/': LOGIN, '/done': HOME });
  await page.goto('https://quiet.example/');
  await page.fill('#user', 'quiet@test.example');
  await page.fill('#pass', 'Fake-Quiet-1!');
  await page.click('#go');
  await (await card(page, 'save')).getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => (await ext.of('quiet.example')).length).toBe(1);
  const stored = await ext.console.evaluate(async () => JSON.stringify(await chrome.storage.local.get()));
  for (const text of [stored, logs.join('\n')]) {
    expect(text).not.toContain('Fake-Quiet-1!');
    expect(text).not.toContain('quiet@test.example');
    expect(text).not.toContain('quiet.example');
  }
  await expect.poll(async () => ext.console.evaluate(async () => JSON.stringify(await chrome.storage.session.get()))).not.toContain('Fake-Quiet-1!');
});

test('locking drops temporary credentials and open cards; the menu unlocks again', async ({ ext, page }) => {
  await ext.site('https://lock.example', { '/': LOGIN, '/done': HOME });
  await ext.add('https://lock.example', 'lock-user', PASSWORD);
  await page.goto('https://lock.example/');
  await page.fill('#user', 'other@test.example');
  await page.fill('#pass', 'Fake-Pending-1!');
  await page.click('#go');
  await card(page, 'save');
  await ext.send('lock');
  await expect.poll(() => findCard(page, 'save')).toBeUndefined();
  expect(await ext.console.evaluate(async () => JSON.stringify(await chrome.storage.session.get()))).not.toContain('Fake-Pending-1!');

  await page.goto('https://lock.example/');
  await clickIcon(page, '#user');
  const menu = await card(page, 'menu');
  await menu.locator('input[type=password]').fill(MASTER);
  await menu.locator('input[type=password]').press('Enter');
  await menu.getByText('lock-user').first().click();
  await expect(page.locator('#pass')).toHaveValue(PASSWORD);
});
