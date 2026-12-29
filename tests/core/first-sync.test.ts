import { describe, expect, it } from 'vitest';
import { Engine } from '../../apps/desktop/src/engine';
import { MemoryStore } from '../../src/core/storage/adapter';
import type { FetchLike } from '../../src/core/storage/backend';
import { emptyEntryInput } from '../../src/core/vault';

const password = 'a-long-master-password';
const cfg = { kind: 'desktop', url: 'http://127.0.0.1:43110', token: '' } as const;

async function remoteVault() {
  const files = new Map<string, string>();
  /** What reading an entry answers */
  const server = { status: 200 };
  const fetch: FetchLike = async (url, init) => {
    const path = new URL(url).pathname;
    if (path === '/vault/entries') return Response.json({ entries: Object.fromEntries([...files.keys()].filter((k) => k.startsWith('/vault/entries/')).map((k) => [k.split('/').pop(), 'sha'])) });
    if (init?.method === 'PUT') {
      files.set(path, String(init.body));
      return Response.json({ sha: 'sha' });
    }
    if (path.startsWith('/vault/entries/') && server.status !== 200) return Response.json({}, { status: server.status });
    return files.has(path) ? new Response(files.get(path), { headers: { etag: 'sha' } }) : Response.json({}, { status: 404 });
  };
  const first = new Engine(new MemoryStore(), fetch);
  const local = await first.add('Personal', password, { kind: 'local' }, 'create');
  await local.vault.add({ ...emptyEntryInput(), title: 'Mail', password: 'fake-password' });
  await first.shareLocal(local, cfg);
  return { server, device: () => new Engine(new MemoryStore(), fetch) };
}

describe('First sync of a connected vault', () => {
  it('leaves the download to the app, which knows until then that the vault is not empty', async () => {
    const { device } = await remoteVault();
    const engine = device();
    const open = await engine.add('Phone', password, cfg, 'connect', { leaveFirstSync: true });
    expect(open.firstSync).toBe(true);
    expect(open.vault.list()).toHaveLength(0);
    expect(await engine.firstSync(open)).toBeNull();
    expect(open.vault.list()).toHaveLength(1);
    const again = await engine.open(open.record, password, { leaveFirstSync: true });
    expect(again.firstSync ?? false).toBe(false);
    expect(again.vault.list()).toHaveLength(1);
  });

  it('stays pending while every download is refused, also after opening it again', async () => {
    const { server, device } = await remoteVault();
    const engine = device();
    server.status = 429;
    const open = await engine.add('Phone', password, cfg, 'connect', { leaveFirstSync: true });
    expect(await engine.firstSync(open).catch((e: Error) => e.message)).toBeTruthy();
    const again = await engine.open(open.record, password, { leaveFirstSync: true });
    expect(again.firstSync).toBe(true);
    server.status = 200;
    expect(await engine.firstSync(again)).toBeNull();
    expect(again.vault.list()).toHaveLength(1);
  });

  it('is over when the command line, which waits for it, gets the vault', async () => {
    const { device } = await remoteVault();
    const open = await device().add('CLI', password, cfg, 'connect');
    expect(open.firstSync ?? false).toBe(false);
    expect(open.vault.list()).toHaveLength(1);
  });
});
