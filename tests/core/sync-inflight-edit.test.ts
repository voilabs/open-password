import { expect, it } from 'vitest';
import { SyncEngine } from '../../src/core/storage/sync';
import { EncryptedCache, MemoryStore } from '../../src/core/storage/adapter';
import type { RemoteBackend } from '../../src/core/storage/backend';
import type { EncryptedFile, UUID } from '../../src/core/types';

it('keeps an edit made while a previous version is being pushed dirty for the next sync', async () => {
  const cache = new EncryptedCache(new MemoryStore());
  let release!: () => void, started!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  const entered = new Promise<void>(resolve => { started = resolve; });
  const backend: RemoteBackend = {
    label: 'test', checkAccess: async () => ({ canWrite: true }), listEntries: async () => new Map(), getEntry: async () => null,
    putEntry: async () => { started(); await blocked; return 'remote-v1'; }, deleteEntry: async () => {}, getMeta: async () => null, putMeta: async () => 'meta',
  };
  const engine = new SyncEngine(backend, cache);
  const id = '11111111-1111-4111-8111-111111111111' as UUID;
  const file = (data: string) => ({ v: 1, salt: 'salt', iv: 'iv', data }) as EncryptedFile;
  await engine.saveLocal(id, file('first'));
  const syncing = engine.sync(); await entered;
  const edit = engine.saveLocal(id, file('second'));
  release(); await syncing; await edit;
  expect(await cache.get(id)).toMatchObject({ dirty: true, sha: 'remote-v1', file: { data: 'second' } });
});
