import { join } from 'node:path';
import { EncryptedCache, MemoryStore } from '../../../src/core/storage/adapter';
import { isUUID, parseEntryJson, parseMetaJson } from '../../../src/core/storage/backend';
import { Vault, emptyEntryInput } from '../../../src/core/vault';
import type { UUID, VaultEntryInput } from '../../../src/core/types';
import { atomicPrivateWrite, digest, readOptional, readdir, vaultDirectory, withFileLock } from './files';

/** A fresh encrypted snapshot per operation avoids stale desktop/CLI writes. */
export class LocalVault {
  constructor(readonly dataDir: string) {}
  async exists(): Promise<boolean> { return (await readOptional(join(this.dataDir, 'vault', 'meta.json'))) !== null; }
  async create(password: string): Promise<void> {
    if (password.length < 12) throw new Error('Ana şifre en az 12 karakter olmalı.');
    const dir = await vaultDirectory(this.dataDir);
    await withFileLock(join(dir, 'meta.json'), async () => {
      if (await this.exists()) throw new Error('Kasa zaten var. Kilit açmayı kullanın.');
      if ((await readdir(dir)).some(name => name.endsWith('.enc'))) throw new Error('Kayıtlar var ancak meta.json eksik. Önce yedeği geri yükleyin.');
      const cache = new EncryptedCache(new MemoryStore());
      const vault = await Vault.create(password, null, cache);
      try { await atomicPrivateWrite(join(dir, 'meta.json'), JSON.stringify(await cache.getMeta())); }
      finally { vault.lock(); }
    });
  }
  async run<T>(password: string, action: (vault: Vault) => Promise<T> | T): Promise<T> {
    const dir = await vaultDirectory(this.dataDir);
    const metaText = await readOptional(join(dir, 'meta.json'));
    if (!metaText) throw new Error('Kasa bulunamadı. Önce kasa oluşturun.');
    const cache = new EncryptedCache(new MemoryStore());
    for (const name of await readdir(dir)) {
      const id = name.slice(0, -4);
      if (!name.endsWith('.enc') || !isUUID(id)) continue;
      const text = await readOptional(join(dir, name));
      if (text === null) continue;
      await cache.put({ id, file: parseEntryJson(id, text), sha: digest(text), dirty: false, deleted: false, updatedAt: new Date().toISOString() });
    }
    const vault = await Vault.unlock(password, parseMetaJson(metaText), null, cache);
    try {
      const result = await action(vault);
      for (const entry of await cache.all()) {
        if (!entry.dirty) continue;
        const path = join(dir, `${entry.id}.enc`);
        await withFileLock(path, async () => {
          if (await readOptional(join(dir, 'meta.json')) !== metaText) throw new Error('Kasanın ana şifresi değişti. Tekrar açın.');
          const current = await readOptional(path);
          if ((current === null ? null : digest(current)) !== entry.sha) throw new Error('Kayıt başka istemcide değişti. Tekrar deneyin.');
          await atomicPrivateWrite(path, JSON.stringify(entry.file));
        });
      }
      return result;
    } finally { vault.lock(); }
  }
}

export function validateInput(value: unknown): VaultEntryInput {
  if (!value || typeof value !== 'object') throw new Error('Geçersiz kayıt.');
  const data = value as Record<string, unknown>;
  for (const key of ['title', 'username', 'password', 'notes']) {
    if (data[key] !== undefined && typeof data[key] !== 'string') throw new Error(`Geçersiz alan: ${key}`);
  }
  for (const key of ['urls', 'tags']) {
    if (data[key] !== undefined && (!Array.isArray(data[key]) || !(data[key] as unknown[]).every(v => typeof v === 'string'))) throw new Error(`Geçersiz alan: ${key}`);
  }
  return { ...emptyEntryInput(), title: String(data.title ?? ''), username: String(data.username ?? ''), password: String(data.password ?? ''), notes: String(data.notes ?? ''), urls: (data.urls ?? []) as string[], tags: (data.tags ?? []) as string[] };
}
export function requireId(value: string): UUID {
  if (!isUUID(value)) throw new Error('Geçerli kayıt UUID değeri gerekli.');
  return value;
}
