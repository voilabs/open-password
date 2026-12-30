/**
 * A Chromium with the built extension and an unlocked local vault. Sites are answered from memory
 * (context.route) on reserved .example domains, and every credential here is made up.
 */

import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test as base, type BrowserContext, type Frame, type Page } from '@playwright/test';
import type { VaultEntry, VaultEntryInput } from '../../../src/core/types';

/** src/shared/i18n.ts (importing it here would need chrome.*) */
const LANG_KEY = 'cfg:lang';
const DIST = fileURLToPath(new URL('../dist', import.meta.url));
export const MASTER = 'e2e-only-master-password';

type Html = string | { readonly body: string; readonly headers?: Record<string, string> };
export type Site = Record<string, Html | ((method: string) => Html)>;

export class Extension {
  constructor(readonly context: BrowserContext, readonly console: Page) {}

  /** Sends a message as the extension's own options page. */
  async send<T>(type: string, payload: unknown = {}): Promise<T> {
    const res = await this.console.evaluate((m) => chrome.runtime.sendMessage(m), { type, payload });
    if (!res?.ok) throw new Error(`${type}: ${res?.error ?? 'refused'}`);
    return res.data as T;
  }

  entries(): Promise<VaultEntry[]> {
    return this.send('listEntries');
  }

  async of(host: string): Promise<VaultEntry[]> {
    return (await this.entries()).filter((e) => e.urls.some((u) => u.includes(host)));
  }

  add(url: string, username: string, password: string, more: Partial<VaultEntryInput> = {}): Promise<VaultEntry> {
    const input: VaultEntryInput = { title: `Test ${username}`, username, password, urls: [url], notes: '', tags: [], customFields: [], favorite: false, ...more };
    return this.send('saveEntry', { input });
  }

  /** Answers every request to `origin`. Paths without a page give an empty document. */
  async site(origin: string, pages: Site): Promise<void> {
    await this.context.route(`${origin}/**`, async (route) => {
      const req = route.request();
      const page = pages[new URL(req.url()).pathname];
      const html = typeof page === 'function' ? page(req.method()) : page ?? '';
      const { body, headers = {} } = typeof html === 'string' ? { body: html } : html;
      await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', headers, body: `<!doctype html><meta name="viewport" content="width=device-width"><title>Test</title>${body}` });
    });
  }
}

export const test = base.extend<{ page: Page }, { ext: Extension }>({
  ext: [
    async ({}, use) => {
      if (!existsSync(join(DIST, 'manifest.json'))) throw new Error('Build the extension first: npm run build');
      const profile = await mkdtemp(join(tmpdir(), 'op-e2e-'));
      const context = await chromium.launchPersistentContext(profile, {
        channel: 'chromium',
        headless: true,
        locale: 'en-US',
        args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
      });
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      const page = await context.newPage();
      await page.goto(`chrome-extension://${new URL(worker.url()).host}/src/options/index.html`);
      const ext = new Extension(context, page);
      context.setDefaultTimeout(6000);
      // The browser's own language follows the operating system
      await page.evaluate((key) => chrome.storage.local.set({ [key]: 'en' }), LANG_KEY);
      await ext.send('setup', { storage: { kind: 'local' }, masterPassword: MASTER, createNew: true });
      // Pages must not depend on the internet, and neither must the tests
      await context.route(/^https?:\/\/(?!.*\.example)/, (route) => route.abort());
      await use(ext);
      await context.close();
      await rm(profile, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
    },
    { scope: 'worker', timeout: 60_000 },
  ],
  page: async ({ ext }, use) => {
    const page = await ext.context.newPage();
    await use(page);
    await page.close();
  },
});
export { expect };

/** The popup, in a tab */
export async function openPopup(ext: Extension, page: Page): Promise<void> {
  await page.setViewportSize({ width: 780, height: 580 });
  // The background answers the popup only outside a tab, so here its requests go through the options page
  await page.exposeFunction('viaOptions', (m: unknown) => ext.console.evaluate((x) => chrome.runtime.sendMessage(x), m));
  await page.addInitScript(() => {
    chrome.runtime.sendMessage = (window as unknown as { viaOptions: typeof chrome.runtime.sendMessage }).viaOptions;
  });
  await page.goto(new URL('/src/popup/index.html', ext.console.url()).href);
}
export const shot = (page: Page, name: string) => (process.env.SHOTS ? page.waitForTimeout(500).then(() => page.screenshot({ path: `${process.env.SHOTS}/${name}.png` })) : null);

// --- The in-page card ---------------------------------------------------------------

export function findCard(page: Page, mode: string): Frame | undefined {
  return page.frames().find((f) => f.url().startsWith('chrome-extension://') && new URL(f.url()).searchParams.get('mode') === mode);
}

export async function card(page: Page, mode: string): Promise<Frame> {
  await expect.poll(() => !!findCard(page, mode), { message: `card "${mode}" opens`, timeout: 10_000 }).toBe(true);
  const frame = findCard(page, mode)!;
  await frame.locator('button').first().waitFor();
  return frame;
}

/** No card of this kind shows up within `ms`. */
export async function noCard(page: Page, mode: string, ms = 3500): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    expect(findCard(page, mode), `card "${mode}" must not open`).toBeUndefined();
    await page.waitForTimeout(100);
  }
}

/** Clicks the icon at the end of a field, which slides in once the field has the focus. It sits in a closed shadow root, so only a real click reaches it. */
export async function clickIcon(page: Page, selector: string): Promise<void> {
  const field = page.locator(selector);
  await field.focus();
  const at = async () => {
    const box = (await field.boundingBox())!;
    return { x: box.x + box.width - 18, y: box.y + box.height / 2 };
  };
  await expect.poll(async () => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, await at()), { message: 'icon is in the field' }).toBe('DIV');
  await page.waitForTimeout(300); // the slide
  const { x, y } = await at();
  await page.mouse.click(x, y);
}

export const STYLE = '<style>body{font:16px sans-serif;padding:140px 40px}input{display:block;width:280px;height:36px;margin:8px 0}</style>';
export const LOGIN = `${STYLE}<form method="post" action="/done"><h1>Sign in</h1>
  <label>E-mail <input id="user" name="email" type="email" autocomplete="username"></label>
  <label>Password <input id="pass" name="password" type="password" autocomplete="current-password"></label>
  <button id="go">Sign in</button></form>`;
export const HOME = `${STYLE}<h1>Dashboard</h1><p>Welcome back</p>`;
