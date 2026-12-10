import { describe, expect, it } from 'vitest';
import { findDuplicateGroups, mergeEntries } from '../../src/core/duplicates';
import { EncryptedCache, MemoryStore } from '../../src/core/storage/adapter';
import type { PasskeyCredential, UUID, VaultEntry } from '../../src/core/types';
import { Vault, emptyEntryInput, entryMatch } from '../../src/core/vault';

let n = 0;
function entry(p: Partial<VaultEntry>): VaultEntry {
  n++;
  return {
    ...emptyEntryInput(),
    id: `id-${n}` as UUID,
    title: `Entry ${n}`,
    createdAt: `2026-01-0${(n % 9) + 1}T00:00:00.000Z`,
    updatedAt: `2026-02-0${(n % 9) + 1}T00:00:00.000Z`,
    ...p,
  };
}

function passkey(id: string, rpId = 'example.com', userHandle = 'u1'): PasskeyCredential {
  return { credentialId: id, rpId, rpName: 'Example', userHandle, userName: 'me@x.com', userDisplayName: 'Me', privateKey: 'k', alg: -7, createdAt: '2026-03-01T00:00:00.000Z' };
}

describe('findDuplicateGroups', () => {
  it('groups the same account on one site, across subdomains and username/e-mail fields', () => {
    const a = entry({ username: 'me@x.com', urls: ['https://accounts.example.com/login'], updatedAt: '2026-01-01T00:00:00.000Z' });
    const b = entry({ username: 'Me@X.com', urls: ['https://example.com'], updatedAt: '2026-05-01T00:00:00.000Z' });
    const c = entry({ username: 'ali', email: 'me@x.com', urls: ['https://www.example.com'] });
    const other = entry({ username: 'someone@else.com', urls: ['https://example.com'] });
    const elsewhere = entry({ username: 'me@x.com', urls: ['https://other.com'] });
    const groups = findDuplicateGroups([a, b, c, other, elsewhere]);
    expect(groups).toHaveLength(1);
    expect(groups[0]!.map((e) => e.id).sort()).toEqual([a.id, b.id, c.id].sort());
    expect(groups[0]![0]!.id).toBe(b.id); // newest first
  });

  it('ignores trashed entries, entries without an account name and Public Suffix List tenants', () => {
    const live = entry({ username: 'me', urls: ['https://example.com'] });
    const trashed = entry({ username: 'me', urls: ['https://example.com'], deletedAt: '2026-04-01T00:00:00.000Z' });
    const noName1 = entry({ username: '', urls: ['https://example.com'] });
    const noName2 = entry({ username: '', urls: ['https://example.com'] });
    const tenantA = entry({ username: 'me', urls: ['https://victim.github.io'] });
    const tenantB = entry({ username: 'me', urls: ['https://attacker.github.io'] });
    expect(findDuplicateGroups([live, trashed, noName1, noName2, tenantA, tenantB])).toEqual([]);
  });
});

describe('mergeEntries', () => {
  it('keeps every password, passkey, TOTP, URL and note', () => {
    const keep = entry({
      title: 'Example',
      username: 'me@x.com',
      password: 'new-pass',
      urls: ['https://example.com'],
      notes: 'main notes',
      passkeys: [passkey('p1')],
      passwordHistory: [{ password: 'ancient', changedAt: '2025-01-01T00:00:00.000Z' }],
      createdAt: '2026-01-05T00:00:00.000Z',
      updatedAt: '2026-05-01T00:00:00.000Z',
    });
    const dup = entry({
      title: 'example.com',
      username: '',
      email: 'me@x.com',
      password: 'old-pass',
      urls: ['https://www.example.com/', 'https://login.example.com'],
      notes: 'second notes',
      passkeys: [passkey('p1'), passkey('p2', 'example.com', 'u2')],
      totp: { secret: 'JBSWY3DPEHPK3PXP', algorithm: 'SHA1', digits: 6, period: 30 },
      tags: ['work'],
      favorite: true,
      createdAt: '2025-12-01T00:00:00.000Z',
      updatedAt: '2026-03-01T00:00:00.000Z',
    });
    const merged = mergeEntries(keep, [dup], '2026-06-01T00:00:00.000Z');
    expect(merged.id).toBe(keep.id);
    expect(merged.password).toBe('new-pass');
    expect(merged.passwordHistory).toEqual([
      { password: 'old-pass', changedAt: '2026-03-01T00:00:00.000Z' },
      { password: 'ancient', changedAt: '2025-01-01T00:00:00.000Z' },
    ]);
    expect(merged.passkeys?.map((p) => p.credentialId)).toEqual(['p1', 'p2']);
    expect(merged.totp?.secret).toBe('JBSWY3DPEHPK3PXP');
    expect(merged.email).toBe('me@x.com');
    expect(merged.urls).toEqual(['https://example.com', 'https://login.example.com']);
    expect(merged.notes).toBe('main notes\n\n---\n\nsecond notes');
    expect(merged.tags).toEqual(['work']);
    expect(merged.favorite).toBe(true);
    expect(merged.createdAt).toBe('2025-12-01T00:00:00.000Z');
    expect(merged.updatedAt).toBe('2026-06-01T00:00:00.000Z');
    expect(merged.deletedAt).toBeUndefined();
  });

  it('keeps a second, different TOTP secret as a hidden field and fills an empty password', () => {
    const keep = entry({ username: 'me', password: '', urls: ['https://example.com'], totp: { secret: 'AAAA', algorithm: 'SHA1', digits: 6, period: 30 } });
    const dup = entry({ username: 'me', password: 'only-pass', urls: ['https://example.com'], totp: { secret: 'BBBB', algorithm: 'SHA1', digits: 6, period: 30, issuer: 'Ex' } });
    const merged = mergeEntries(keep, [dup], '2026-06-01T00:00:00.000Z');
    expect(merged.password).toBe('only-pass');
    expect(merged.passwordHistory).toBeUndefined();
    expect(merged.totp?.secret).toBe('AAAA');
    expect(merged.customFields).toEqual([{ name: 'TOTP', value: expect.stringContaining('secret=BBBB'), hidden: true }]);
  });
});

describe('Vault.merge', () => {
  it('saves the merged entry and moves the others to the trash', async () => {
    const v = await Vault.create('correct horse battery', null, new EncryptedCache(new MemoryStore()));
    const a = await v.add({ ...emptyEntryInput(), title: 'A', username: 'me', password: 'one', urls: ['https://example.com'] });
    const b = await v.add({ ...emptyEntryInput(), title: 'B', username: 'me', password: 'two', urls: ['https://example.com'], passkeys: [passkey('p9')] });
    const merged = await v.merge(a.id, [b.id]);
    expect(merged.passkeys?.map((p) => p.credentialId)).toEqual(['p9']);
    expect(merged.passwordHistory?.[0]?.password).toBe('two');
    expect(v.list().map((e) => e.id)).toEqual([a.id]);
    expect(v.listTrash().map((e) => e.id)).toEqual([b.id]);
    await expect(v.merge(a.id, [b.id])).rejects.toThrow(); // already trashed
  });
});

describe('entryMatch', () => {
  it("uses the entry's own match mode before the default", () => {
    const strict = entry({ urls: ['https://a.bc.com'], matchMode: 'host' });
    const wide = entry({ urls: ['https://a.bc.com'], matchMode: 'domain' });
    const plain = entry({ urls: ['https://a.bc.com'] });
    expect(entryMatch(strict, 'https://b.bc.com', 'domain')).toBe('none');
    expect(entryMatch(wide, 'https://b.bc.com', 'host')).toBe('domain');
    expect(entryMatch(plain, 'https://b.bc.com')).toBe('none');
    expect(entryMatch(plain, 'https://b.bc.com', 'domain')).toBe('domain');
  });
});
