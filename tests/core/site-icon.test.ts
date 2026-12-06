import { describe, expect, it } from 'vitest';
import { brandIcon, isEntryIcon, siteHost, siteLabel } from '../../src/core/site-icon';
import { EncryptedCache, MemoryStore } from '../../src/core/storage/adapter';
import { Vault, emptyEntryInput } from '../../src/core/vault';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

describe('site icons', () => {
  it('finds the site label', () => {
    expect(siteHost('https://www.GitHub.com/login')).toBe('github.com');
    expect(siteHost('netflix.com.tr')).toBe('netflix.com.tr');
    expect(siteLabel('accounts.google.com')).toBe('google');
    expect(siteLabel('netflix.com.tr')).toBe('netflix');
    expect(siteLabel('ko-fi.com')).toBe('kofi');
    expect(siteLabel('localhost')).toBe('');
  });

  it('has bundled logos for known brands only', () => {
    expect(brandIcon('https://github.com/login')?.color).toMatch(/^#[0-9A-F]{6}$/i);
    expect(brandIcon('store.steampowered.com')).toEqual(brandIcon('steam.com'));
    expect(brandIcon('https://my-own-site.example')).toBeUndefined();
    expect(brandIcon(undefined)).toBeUndefined();
  });

  it('accepts only small raster data URLs', () => {
    expect(isEntryIcon(PNG)).toBe(true);
    expect(isEntryIcon('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isEntryIcon('https://github.com/favicon.ico')).toBe(false);
    expect(isEntryIcon(`data:image/png;base64,${'A'.repeat(20_000)}`)).toBe(false);
  });

  it('saves an icon without touching updatedAt, and keeps it through edits on the same site', async () => {
    const v = await Vault.create('correct horse battery', null, new EncryptedCache(new MemoryStore()));
    const e = await v.add({ ...emptyEntryInput(), title: 'GitHub', urls: ['https://github.com/login'] });
    await v.setIcon(e.id, PNG);
    expect(v.get(e.id)?.icon).toBe(PNG);
    expect(v.get(e.id)?.updatedAt).toBe(e.updatedAt);
    await expect(v.setIcon(e.id, 'data:text/html;base64,AAAA')).rejects.toThrow();

    const { icon: _drop, ...input } = { ...emptyEntryInput(), title: 'GitHub (work)', urls: ['https://github.com/'] };
    await v.update(e.id, input);
    expect(v.get(e.id)?.icon).toBe(PNG);
    await v.update(e.id, { ...input, urls: ['https://gitlab.com/'] });
    expect(v.get(e.id)?.icon).toBeUndefined();
  });
});
