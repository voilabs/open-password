/** Toolbar badge: the count matches the popup's "For this site" list and never leaks a locked vault. */
import { describe, expect, it } from 'vitest';
import { EncryptedCache, MemoryStore } from '@core/storage/adapter';
import { Vault, emptyEntryInput } from '@core/vault';
import { badgeCount, badgeText } from '../src/shared/badge';

async function vaultWith(urls: string[][]): Promise<Vault> {
  const v = await Vault.create('correct horse battery', null, new EncryptedCache(new MemoryStore()));
  for (const [i, u] of urls.entries()) await v.add({ ...emptyEntryInput(), title: `E${i}`, username: `u${i}`, urls: u });
  return v;
}

describe('toolbar badge', () => {
  it('counts the entries the popup lists for the tab, with the same subdomain rules', async () => {
    const v = await vaultWith([['https://a.bc.com'], ['https://www.a.bc.com/login'], ['https://b.bc.com'], ['https://other.com']]);
    expect(badgeCount('https://a.bc.com/page', v, 'host')).toBe(v.matchForUrl('https://a.bc.com/page', 'host').length);
    expect(badgeCount('https://a.bc.com/page', v, 'host')).toBe(2);
    expect(badgeCount('https://a.bc.com/page', v, 'domain')).toBe(3);
    expect(badgeCount('https://nothing.example', v, 'host')).toBe(0);
  });

  it('shows nothing when locked, on non-web pages, or with no matches', async () => {
    const v = await vaultWith([['https://a.bc.com']]);
    expect(badgeCount('https://a.bc.com', null, 'host')).toBeNull();
    expect(badgeCount('chrome://settings', v, 'host')).toBeNull();
    expect(badgeCount('file:///C:/a.html', v, 'host')).toBeNull();
    expect(badgeCount(undefined, v, 'host')).toBeNull();
    expect(badgeText(null)).toBe('');
    expect(badgeText(0)).toBe('');
    expect(badgeText(2)).toBe('2');
    expect(badgeText(150)).toBe('99+');
  });
});
