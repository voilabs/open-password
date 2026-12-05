import { describe, expect, it } from 'vitest';
import { Engine } from '../../apps/desktop/src/engine';
import { MemoryStore } from '../../src/core/storage/adapter';
import { emptyEntryInput } from '../../src/core/vault';
import type { FetchLike } from '../../src/core/storage/backend';

function target() {
  const files = new Map<string, string>();
  const fetch: FetchLike = async (url, init) => {
    const path = new URL(url).pathname;
    if (path === '/vault/entries') return Response.json({ entries: Object.fromEntries([...files.keys()].filter(k => k.startsWith('/vault/entries/')).map(k => [k.split('/').pop(), 'sha'])) });
    if (init?.method === 'PUT') {
      if (files.has(path)) return Response.json({}, { status: 409 });
      files.set(path, String(init.body));
      return Response.json({ sha: 'sha' });
    }
    return files.has(path) ? new Response(files.get(path), { headers: { etag: 'sha' } }) : Response.json({}, { status: 404 });
  };
  return { files, fetch };
}

describe('Share an app-local vault with the desktop extension', () => {
  it('keeps the same vault identity, publishes ciphertext and opens from a second client', async () => {
    const remote = target();
    const engine = new Engine(new MemoryStore(), remote.fetch);
    const password = 'a-long-master-password';
    const local = await engine.add('Personal', password, { kind: 'local' }, 'create');
    await local.vault.add({ ...emptyEntryInput(), title: 'Mail', password: 'secret-password' });
    const cfg = { kind: 'desktop', url: 'http://127.0.0.1:43110', token: '' } as const;
    const shared = await engine.shareLocal(local, cfg);
    expect(local.vault.list()).toHaveLength(1);
    expect(await engine.list()).toEqual([{ ...local.record, kind: 'desktop', label: 'desktop app: http://127.0.0.1:43110' }]);
    expect(shared.record.id).toBe(local.record.id);
    expect(shared.record.name).toBe(local.record.name);
    const reopened = await engine.open(shared.record, password);
    expect(reopened.vault.list()[0]?.password).toBe('secret-password');
    expect([...remote.files.values()].join('')).not.toContain('secret-password');
    const second = new Engine(new MemoryStore(), remote.fetch);
    const opened = await second.add('Connected', password, cfg, 'connect');
    expect(opened.vault.list()[0]?.password).toBe('secret-password');
    expect(shared.vault.list()[0]?.title).toBe('Mail');
    await shared.vault.add({ ...emptyEntryInput(), title: 'Added after sharing', password: 'offline-secret' });
    const afterEdit = await engine.open(shared.record, password, { sync: false });
    expect(afterEdit.vault.list().some(entry => entry.title === 'Added after sharing')).toBe(true);
    const before = new Map(remote.files);
    await expect(engine.shareLocal(local, cfg)).rejects.toThrow('already contains');
    expect(remote.files).toEqual(before);
  });
});
