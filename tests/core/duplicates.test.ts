import { describe, expect, it } from 'vitest';
import { accountLabel, findDuplicateGroups, findInEachVault, findPossibleDuplicates, haveDifferentPasskeyUsers, likelySame, mergeEntries, mergePlan, sameSiteEntries, suggestedKeep } from '../../src/core/duplicates';
import { moveUse, parseUse, rememberUse } from '../../src/core/usage';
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

describe('entries without an account name', () => {
  const urls = ['https://example.com'];
  const nameless = (p: Partial<VaultEntry> = {}): VaultEntry => entry({ username: '', urls, ...p });

  it('go by the account name in their passkey', () => {
    const login = entry({ username: 'Me@x.com', urls });
    const key = nameless({ passkeys: [passkey('p1')] });
    const keyWithoutUrl = nameless({ urls: [], passkeys: [passkey('p2', 'login.example.com')] });
    expect(findDuplicateGroups([login, key, keyWithoutUrl])[0]).toHaveLength(3);
    expect(findPossibleDuplicates([login, key, keyWithoutUrl])).toEqual([]);
  });
  it('an own name wins over the passkey name', () => {
    expect(findDuplicateGroups([entry({ username: 'me@x.com', urls }), entry({ username: 'other', urls, passkeys: [passkey('p1')] })])).toEqual([]);
  });
  it('are only possible matches when nothing names the account', () => {
    const key = nameless({ passkeys: [{ ...passkey('p1'), userName: '' }] });
    const a = entry({ username: 'a', urls });
    const b = entry({ username: 'b', urls: ['https://login.example.com'] });
    const elsewhere = nameless({ urls: ['https://other.com'] });
    const all = [key, a, b, elsewhere, nameless({ deletedAt: '2026-04-01T00:00:00.000Z' })];
    expect(findDuplicateGroups(all)).toEqual([]);
    expect(findPossibleDuplicates(all).map((g) => g.map((e) => e.id).sort())).toEqual([[key.id, a.id, b.id].sort()]);
    expect(findPossibleDuplicates([a, b])).toEqual([]);
    expect(sameSiteEntries(a, all).map((e) => e.id).sort()).toEqual([key.id, b.id].sort());
  });
  it('lists entries that share two sites once', () => {
    const two = ['https://example.com', 'https://example.org'];
    expect(findPossibleDuplicates([nameless({ urls: two }), nameless({ urls: two })])).toHaveLength(1);
  });
  it('exact copies are duplicates, with or without a site', () => {
    const copies = [nameless({ password: 'fake' }), nameless({ password: 'fake' }), nameless({ password: 'fake' })];
    expect(findDuplicateGroups(copies)[0]).toHaveLength(3);
    expect(findPossibleDuplicates(copies)).toEqual([]);
    const note = { title: 'Home Wi-Fi', urls: [], password: 'fake-wifi' };
    expect(findDuplicateGroups([nameless(note), nameless({ ...note, title: 'home wi-fi ' })])).toHaveLength(1);
    expect(findDuplicateGroups([entry({ title: 'Bank', username: 'me', password: 'a' }), entry({ title: 'Bank', username: 'me', password: 'b' })])).toHaveLength(1);
  });
  it('the same title with other content, or nothing in it, is no copy', () => {
    const note = { title: 'Wi-Fi', urls: [] };
    expect(findDuplicateGroups([nameless({ ...note, password: 'a' }), nameless({ ...note, password: 'b' })])).toEqual([]);
    expect(findDuplicateGroups([nameless(note), nameless(note)])).toEqual([]);
  });
  it('notices passkeys of different users of one site', () => {
    const one = { passkeys: [passkey('p1')] };
    expect(haveDifferentPasskeyUsers([one, { passkeys: [passkey('p2')] }, { passkeys: [passkey('p3', 'other.com', 'u9')] }])).toBe(false);
    expect(haveDifferentPasskeyUsers([one, { passkeys: [passkey('p2', 'example.com', 'u2')] }])).toBe(true);
  });
  it('ticks the unnamed entries and an only named one, but never entries the site tells apart', () => {
    const [n1, n2, a, b] = [nameless(), nameless(), entry({ username: 'a', urls }), entry({ username: 'b', urls })];
    expect(likelySame([n1, a])).toEqual([n1, a]);
    expect(likelySame([n1, n2, a, b])).toEqual([n1, n2]);
    expect(likelySame([n1, a, b])).toEqual([]);
    const other = (id: string, user: string): VaultEntry => nameless({ passkeys: [{ ...passkey(id, 'example.com', user), userName: '' }] });
    expect(likelySame([other('p1', 'u1'), other('p2', 'u2')])).toEqual([]);
    expect([accountLabel(a), accountLabel(nameless({ passkeys: [passkey('p')] })), accountLabel(n1)]).toEqual(['a', 'me@x.com', '']);
  });
  it('looks for duplicates in each vault by itself', () => {
    const [x, y, z] = [entry({ username: 'me', urls }), entry({ username: 'me', urls }), entry({ username: 'me', urls })];
    const groups = findInEachVault(findDuplicateGroups, [x, y, z], (id) => (id === z.id ? 'work' : 'home'));
    expect(groups.map((g) => g.map((e) => e.id).sort())).toEqual([[x.id, y.id].sort()]);
  });
  it('keep the entry with a name, then with a password; merging keeps every passkey', () => {
    const newest = nameless({ passkeys: [{ ...passkey('p1'), userName: '' }], updatedAt: '2026-09-01T00:00:00.000Z' });
    const pw = nameless({ password: 'fake', passkeys: [{ ...passkey('p2'), userName: '' }] });
    const named = entry({ username: 'me', urls });
    expect(suggestedKeep([newest, pw])!.id).toBe(pw.id);
    expect(suggestedKeep([newest, pw, named])!.id).toBe(named.id);
    const merged = mergeEntries(named, [newest, pw], '2026-10-01T00:00:00.000Z');
    expect([merged.username, merged.password, merged.passkeys?.map((p) => p.credentialId)]).toEqual(['me', 'fake', ['p1', 'p2']]);
  });
});

describe('choosing what stays', () => {
  const urls = ['https://example.com'];
  const old = entry({ username: 'me', urls, password: 'old', updatedAt: '2026-01-01T00:00:00.000Z' });
  const mid = entry({ username: 'me', urls, password: 'mid', updatedAt: '2026-02-01T00:00:00.000Z' });
  const fresh = entry({ username: 'me', urls, password: 'fresh', updatedAt: '2026-03-01T00:00:00.000Z' });
  const all = { ids: [old.id, mid.id, fresh.id] };

  it('goes by the last use or the last change, and the user\'s own pick wins', () => {
    const used = { [old.id]: 200, [mid.id]: 100 };
    expect(mergePlan([fresh, mid, old], all, 'used', used)).toEqual({ keep: old, others: [mid, fresh] });
    expect(mergePlan([old, mid, fresh], all, 'changed', used)).toEqual({ keep: fresh, others: [mid, old] });
    expect(mergePlan([old, mid, fresh], { ...all, keep: mid.id }, 'used', used)?.keep).toBe(mid);
    // Nothing used yet: the newest
    expect(mergePlan([old, mid, fresh], all)?.keep).toBe(fresh);
  });
  it('needs two entries, and forgets a kept one that was unticked', () => {
    expect(mergePlan([old, mid, fresh], { ids: [old.id] })).toBeUndefined();
    expect(mergePlan([old, mid, fresh], { ids: [old.id, mid.id], keep: fresh.id })?.keep).toBe(mid);
  });
  it('hands the latest use to the kept entry and ignores broken records', () => {
    const map = rememberUse(rememberUse({}, old.id, 5), mid.id, 9);
    expect(moveUse(map, fresh.id, [old.id, mid.id])).toEqual({ [fresh.id]: 9 });
    expect(moveUse(map, old.id, [fresh.id])).toEqual(map);
    expect(moveUse({}, old.id, [mid.id])).toEqual({});
    expect([parseUse('{"a":5,"b":"x","c":-1}'), parseUse('nope'), parseUse(null), parseUse('[1]')]).toEqual([{ a: 5 }, {}, {}, {}]);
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
