/** Connecting to a vault that exists already, against a WebDAV server of its own on this computer. */
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { expect, Extension, MASTER, shot, test } from './fixtures';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));

async function webdav() {
  const files = new Map<string, { body: string; etag: string }>();
  /** What reading an entry does */
  const entries = { mode: 'ok' as 'ok' | 'hold' | 'fail' };
  let n = 0;
  const server = createServer((req, res) => {
    const path = req.url ?? '/';
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', async () => {
      const file = files.get(path);
      if (req.method === 'PUT') {
        const etag = `"${++n}"`;
        files.set(path, { body, etag });
        return res.writeHead(201, { ETag: etag }).end();
      }
      if (req.method === 'DELETE') return res.writeHead(files.delete(path) ? 204 : 404).end();
      if (req.method === 'MKCOL') return res.writeHead(201).end();
      if (req.method === 'PROPFIND') {
        const all = [...files].map(([href, f]) => `<d:response><d:href>${href}</d:href><d:getetag>${f.etag}</d:getetag></d:response>`);
        return res.writeHead(207).end(`<d:multistatus>${all.join('')}</d:multistatus>`);
      }
      if (path.endsWith('.enc')) {
        while (entries.mode === 'hold') await new Promise((r) => setTimeout(r, 30));
        if (entries.mode === 'fail') return res.writeHead(429).end();
      }
      if (!file) return res.writeHead(404).end();
      return res.writeHead(200, { ETag: file.etag }).end(file.body);
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, entries, close: () => server.close() };
}

test('a vault that is still coming down shows the sync, never an empty vault', async () => {
  test.setTimeout(60_000);
  const dir = await mkdtemp(join(tmpdir(), 'op-sync-'));
  const dist = join(dir, 'dist');
  await cp(DIST, dist, { recursive: true });
  // The browser's own question for access to the server cannot be answered here
  const manifest = JSON.parse(await readFile(join(dist, 'manifest.json'), 'utf8')) as { host_permissions: string[] };
  manifest.host_permissions.push('http://127.0.0.1/*');
  await writeFile(join(dist, 'manifest.json'), JSON.stringify(manifest));

  const server = await webdav();
  const context = await chromium.launchPersistentContext(join(dir, 'profile'), {
    channel: 'chromium',
    headless: true,
    locale: 'en-US',
    args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const base = `chrome-extension://${new URL(worker.url()).host}/src/options/`;
    const own = await context.newPage();
    await own.goto(`${base}index.html`);
    await own.evaluate(() => chrome.storage.local.set({ 'cfg:lang': 'en' }));
    const ext = new Extension(context, own);
    const storage = { kind: 'webdav', url: server.url, username: 'fake', password: 'fake' };

    // A new vault has nothing to wait for
    await ext.send('setup', { storage, masterPassword: MASTER, createNew: true });
    expect((await ext.send<{ firstSync: boolean }>('bootstrap')).firstSync).toBe(false);
    await ext.add('https://remote.example', 'remote-user', 'Fake-Remote-1!', { title: 'Remote entry' });
    await ext.send('sync');

    // The same vault on a "new device"
    await ext.send('resetDevice');
    await own.evaluate(() => chrome.storage.local.set({ 'cfg:lang': 'en' }));
    server.entries.mode = 'hold';
    await ext.send('setup', { storage, masterPassword: MASTER, createNew: false });
    const page = await context.newPage();
    await page.setViewportSize({ width: 780, height: 580 });
    await page.goto(`${base}vault.html`);
    await expect(page.getByRole('heading', { name: 'Syncing your vault' })).toBeVisible();
    await expect(page.getByText('No entries yet')).toHaveCount(0);
    await shot(page, 'first-sync');

    // Every download refused: says so, and neither closes the way in nor pretends it is done
    server.entries.mode = 'fail';
    await expect(page.getByRole('heading', { name: 'Sync did not finish' })).toBeVisible();
    await shot(page, 'first-sync-failed');
    await page.getByRole('button', { name: 'Open the vault anyway' }).click();
    await expect(page.getByText('No entries yet')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Sync did not finish' })).toBeVisible();

    server.entries.mode = 'ok';
    await page.getByRole('button', { name: 'Sync now' }).click();
    await expect(page.getByRole('main').getByText('remote-user')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('main').getByText('remote-user')).toBeVisible();
    expect((await ext.send<{ firstSync: boolean }>('bootstrap')).firstSync).toBe(false);
  } finally {
    server.entries.mode = 'ok';
    await context.close();
    server.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => undefined);
  }
});
