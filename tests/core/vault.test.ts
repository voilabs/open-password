import { describe, expect, it } from 'vitest';
import { generatePassword } from '../../src/core/generator';
import { EncryptedCache, MemoryStore } from '../../src/core/storage/adapter';
import { GitHubClient, type FetchLike } from '../../src/core/storage/github';
import { matchUrl, registrableDomain } from '../../src/core/url';
import { Vault, WrongPasswordError, emptyEntryInput } from '../../src/core/vault';

function fakeGitHub(): FetchLike {
  const files = new Map<string, { text: string; sha: string }>();
  let n = 0;
  const json = (s: number, b?: unknown) => new Response(b === undefined ? null : JSON.stringify(b), { status: s });
  return async (url, init) => {
    const p = new URL(url).pathname.replace('/repos/me/vault/', '');
    const m = init?.method ?? 'GET';
    if (p.startsWith('git/trees/')) {
      return files.size ? json(200, { sha: 'x', truncated: false, tree: [...files].map(([path, f]) => ({ path, type: 'blob', sha: f.sha })) }) : json(409, {});
    }
    const path = p.replace('contents/', ''), cur = files.get(path);
    if (m === 'GET') return cur ? json(200, { type: 'file', sha: cur.sha, encoding: 'base64', content: Buffer.from(cur.text).toString('base64') }) : json(404, {});
    const body = JSON.parse(String(init?.body)) as { sha?: string; content?: string };
    if (cur?.sha !== body.sha) return json(409, {});
    if (m === 'DELETE') { files.delete(path); return json(200, {}); }
    const sha = `s${++n}`;
    files.set(path, { text: Buffer.from(body.content!, 'base64').toString(), sha });
    return json(201, { content: { sha } });
  };
}

const cfg = { repo: 'me/vault', token: 'github_pat_' + 'a'.repeat(30), branch: 'main' };

describe('vault', () => {
  it('oluştur, ekle, senkronla, ikinci cihazda aç', async () => {
    const f = fakeGitHub();
    const c1 = new EncryptedCache(new MemoryStore());
    const v1 = await Vault.create('correct horse battery', new GitHubClient(cfg, f), c1);
    const e = await v1.add({ ...emptyEntryInput(), title: 'GitHub', username: 'ali', password: 'x', urls: ['https://github.com/login'] });
    await v1.sync();

    const client2 = new GitHubClient(cfg, f);
    const c2 = new EncryptedCache(new MemoryStore());
    const meta = await Vault.loadMeta(client2, c2);
    await expect(Vault.unlock('wrong', meta!, client2, c2)).rejects.toBeInstanceOf(WrongPasswordError);
    const v2 = await Vault.unlock('correct horse battery', meta!, client2, c2);
    await v2.sync();
    expect(v2.get(e.id)?.username).toBe('ali');
    expect(v2.matchForUrl('https://gist.github.com/x')).toHaveLength(0); // exact host by default
    expect(v2.matchForUrl('https://gist.github.com/x', 'domain')[0]?.quality).toBe('domain');
    expect(v2.matchForUrl('https://www.github.com/login')[0]?.quality).toBe('exact');
    expect(v2.search('git')).toHaveLength(1);
    v2.lock();
    expect(() => v2.list()).toThrow();
  }, 30_000);

  it('url ve şifre üretici', () => {
    expect(registrableDomain('a.b.example.com.tr')).toBe('example.com.tr');
    expect(matchUrl('example.com', 'https://evil-example.com')).toBe('none');
    const p = generatePassword({ length: 24, lowercase: true, uppercase: true, digits: true, symbols: false, excludeAmbiguous: true });
    expect(p).toHaveLength(24);
    expect(p).toMatch(/[a-z]/); expect(p).toMatch(/[A-Z]/); expect(p).toMatch(/\d/);
  });

  it('şifre geçmişi ve çöp kutusu', async () => {
    const v = await Vault.create('correct horse battery', null, new EncryptedCache(new MemoryStore()));
    const e = await v.add({ ...emptyEntryInput(), title: 'Mail', username: 'ali', password: 'old-password-1' });
    const updated = await v.update(e.id, { ...emptyEntryInput(), title: 'Mail', username: 'ali', password: 'new-password-2' });
    expect(updated.passwordHistory?.map((h) => h.password)).toEqual(['old-password-1']);

    await v.trash(e.id);
    expect(v.list()).toHaveLength(0);
    expect(v.listTrash().map((x) => x.id)).toEqual([e.id]);

    await v.restore(e.id);
    expect(v.list().map((x) => x.id)).toEqual([e.id]);
    expect(v.listTrash()).toHaveLength(0);

    // Master password değiştirme (rekey)
    const cache = new EncryptedCache(new MemoryStore());
    const v2 = await Vault.create('old-master-password-123', null, cache);
    const added = await v2.add({ ...emptyEntryInput(), title: 'Banka', username: 'ali', password: 'secret' });
    const { meta: nextMeta } = await v2.rekey('new-master-password-456', null, cache);
    await expect(Vault.unlock('old-master-password-123', nextMeta, null, cache)).rejects.toBeInstanceOf(WrongPasswordError);
    const reopened = await Vault.unlock('new-master-password-456', nextMeta, null, cache);
    expect(reopened.get(added.id)?.password).toBe('secret');
  }, 30_000);
});
