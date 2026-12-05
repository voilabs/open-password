import { describe, expect, it } from 'vitest';
import { EncryptedCache, MemoryStore } from '../../src/core/storage/adapter';
import { GitHubClient, SyncEngine, type FetchLike } from '../../src/core/storage/github';
import type { EncryptedFile, UUID } from '../../src/core/types';

/** GitHub Contents/Trees API'sinin minimal bellek-içi taklidi. */
function fakeGitHub() {
  const files = new Map<string, { text: string; sha: string }>();
  let n = 0;
  const json = (status: number, body?: unknown) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status });
  const fetchImpl: FetchLike = async (url, init) => {
    const u = new URL(url);
    const p = u.pathname.replace('/repos/me/vault/', '');
    const method = init?.method ?? 'GET';
    if (p.startsWith('git/trees/')) {
      if (files.size === 0) return json(409, {});
      return json(200, { sha: 'x', truncated: false, tree: [...files].map(([path, f]) => ({ path, type: 'blob', sha: f.sha })) });
    }
    const path = p.replace('contents/', '');
    const cur = files.get(path);
    if (method === 'GET') {
      if (!cur) return json(404, {});
      return json(200, { type: 'file', sha: cur.sha, encoding: 'base64', content: Buffer.from(cur.text).toString('base64') });
    }
    const body = JSON.parse(String(init?.body)) as { sha?: string; content?: string };
    if ((cur?.sha ?? undefined) !== body.sha) return json(cur ? 409 : 422, {});
    if (method === 'DELETE') { files.delete(path); return json(200, {}); }
    const sha = `sha${++n}`;
    files.set(path, { text: Buffer.from(body.content!, 'base64').toString(), sha });
    return json(201, { content: { sha } });
  };
  return { files, fetchImpl };
}

const cfg = { repo: 'me/vault', token: 'github_pat_' + 'a'.repeat(30), branch: 'main' };
const ID = '11111111-1111-4111-8111-111111111111' as UUID;
const file = (d: string): EncryptedFile => ({ v: 1, salt: 'AAAA', iv: 'BBBB', data: d } as EncryptedFile);

describe('github sync', () => {
  it('push, başka cihazdan pull, çakışma ve silme', async () => {
    const gh = fakeGitHub();
    const a = new SyncEngine(new GitHubClient(cfg, gh.fetchImpl), new EncryptedCache(new MemoryStore()));
    const b = new SyncEngine(new GitHubClient(cfg, gh.fetchImpl), new EncryptedCache(new MemoryStore()));

    await a.saveLocal(ID, file('one'));
    expect((await a.sync()).pushed).toEqual([ID]);
    expect(gh.files.has(`vault/${ID}.enc`)).toBe(true);

    expect((await b.sync()).pulled).toEqual([ID]);
    expect((await b.listLocal())[0]?.file.data).toBe('one');

    // İki cihaz aynı kaydı değiştirir → b önce push eder, a çakışır (varsayılan: yerel kazanır)
    await b.saveLocal(ID, file('from-b'));
    await a.saveLocal(ID, file('from-a'));
    await b.sync();
    const ra = await a.sync();
    expect(ra.conflicts).toEqual([ID]);
    expect(ra.pushed).toEqual([ID]);

    await b.sync();
    expect((await b.listLocal())[0]?.file.data).toBe('from-a');

    await a.deleteLocal(ID);
    expect((await a.sync()).deletedRemote).toEqual([ID]);
    expect((await b.sync()).deletedLocal).toEqual([ID]);
    expect(await b.listLocal()).toEqual([]);
  });
});
