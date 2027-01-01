import { describe, expect, it } from 'vitest';
import { downloadSiteIcon, fillMissingIcons, iconCandidates, isPublicHost, type IconFetch } from '../../src/core/site-icon-fetch';
import { EncryptedCache, MemoryStore } from '../../src/core/storage/adapter';
import { Vault, emptyEntryInput } from '../../src/core/vault';

const PNG = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));

function fakeWeb(pages: Record<string, { type: string; body: string | Uint8Array }>): { fetch: IconFetch; seen: Array<{ url: string; init?: RequestInit }> } {
  const seen: Array<{ url: string; init?: RequestInit }> = [];
  const fetch: IconFetch = async (url, init) => {
    seen.push({ url, ...(init ? { init } : {}) });
    const p = pages[url];
    if (!p) return new Response('not found', { status: 404 });
    return new Response(p.body as BodyInit, { status: 200, headers: { 'content-type': p.type } });
  };
  return { fetch, seen };
}

describe('site icon download', () => {
  it('only asks public sites', () => {
    expect(isPublicHost('github.com')).toBe(true);
    expect(isPublicHost('192.168.1.1')).toBe(false);
    expect(isPublicHost('router.local')).toBe(false);
    expect(isPublicHost('localhost')).toBe(false);
    expect(isPublicHost('nas')).toBe(false);
  });

  it('reads icon links from the page, best first', () => {
    const html = `<head>
      <link rel="apple-touch-icon" href="/apple.png">
      <link rel="icon" type="image/png" sizes="32x32" href="/fav-32.png">
      <link rel='shortcut icon' href=https://cdn.example.net/f.ico>
      <link rel="mask-icon" href="/mask.svg">
      <link rel="stylesheet" href="/x.css">`;
    expect(iconCandidates(html, 'https://site.com/', false)).toEqual([
      'https://site.com/fav-32.png',
      'https://cdn.example.net/f.ico',
      'https://site.com/apple.png',
    ]);
    expect(iconCandidates(html, 'https://site.com/', true)[0]).toBe('https://site.com/apple.png');
  });

  it('downloads without cookies or referrer and falls back to /favicon.ico', async () => {
    const web = fakeWeb({
      'https://site.com/': { type: 'text/html', body: '<link rel="icon" href="/missing.png">' },
      'https://site.com/favicon.ico': { type: 'image/png', body: PNG },
    });
    const icon = await downloadSiteIcon('https://www.site.com/login', web.fetch);
    expect(icon).toMatch(/^data:image\/png;base64,/);
    expect(web.seen.map((s) => s.url)).toEqual(['https://site.com/', 'https://site.com/missing.png', 'https://site.com/favicon.ico']);
    expect(web.seen.every((s) => s.init?.credentials === 'omit' && s.init?.referrerPolicy === 'no-referrer')).toBe(true);
    expect(await downloadSiteIcon('http://10.0.0.1/', web.fetch)).toBeNull();
  });

  it('does not request local or cleartext icon links advertised by a public page', async () => {
    const web = fakeWeb({
      'https://site.com/': { type: 'text/html', body: '<link rel="icon" href="https://127.0.0.1/fav.png"><link rel="icon" href="http://cdn.site.com/fav.png">' },
      'https://site.com/favicon.ico': { type: 'image/png', body: PNG },
    });
    expect(await downloadSiteIcon('https://site.com', web.fetch)).toMatch(/^data:image\/png;base64,/);
    expect(web.seen.map((s) => s.url)).toEqual(['https://site.com/', 'https://site.com/favicon.ico']);
  });

  it('rejects a response after an insecure final redirect', async () => {
    const fetch: IconFetch = async (url) => {
      if (url.endsWith('/favicon.ico')) {
        const response = new Response(PNG as BodyInit, { headers: { 'content-type': 'image/png' } });
        Object.defineProperty(response, 'url', { value: 'http://redirected.example.org/favicon.ico' });
        return response;
      }
      return new Response('not found', { status: 404 });
    };
    expect(await downloadSiteIcon('https://site.com', fetch)).toBeNull();
  });

  it('fills entries once per site and remembers sites without an icon', async () => {
    const v = await Vault.create('correct horse battery', null, new EncryptedCache(new MemoryStore()));
    const a = await v.add({ ...emptyEntryInput(), title: 'A', urls: ['https://site.com/a'] });
    const b = await v.add({ ...emptyEntryInput(), title: 'B', urls: ['site.com'] });
    await v.add({ ...emptyEntryInput(), title: 'C', urls: ['https://no-icon.org'] });
    await v.add({ ...emptyEntryInput(), title: 'Router', urls: ['http://192.168.1.1'] });
    const web = fakeWeb({ 'https://site.com/favicon.ico': { type: 'image/x-icon', body: PNG } });
    const missed = new Map<string, number>();
    const misses = { get: async (h: string) => missed.get(h), set: async (h: string, t: number) => void missed.set(h, t) };

    expect(await fillMissingIcons(v, web.fetch, { misses, now: 1000 })).toBe(2);
    expect(v.get(a.id)?.icon).toBe(v.get(b.id)?.icon);
    expect([...missed.keys()]).toEqual(['no-icon.org']);
    expect(web.seen.some((s) => s.url.includes('192.168'))).toBe(false);

    const before = web.seen.length;
    expect(await fillMissingIcons(v, web.fetch, { misses, now: 2000 })).toBe(0);
    expect(web.seen.length).toBe(before); // nothing asked again
  });
});
