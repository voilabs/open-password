/**
 * Platformdan bağımsız depolama sözleşmeleri.
 *
 *  - Eklenti:   chrome.storage.local  → apps/extension/src/shared/chromeStore.ts
 *  - Mobil:     AsyncStorage / SecureStore
 *  - Masaüstü:  dosya sistemi / Tauri store
 *
 * Bu arayüzler ÜZERİNDEN YALNIZCA ŞİFRELİ veri (EncryptedFile) ve gizli
 * olmayan meta veri saklanmalıdır.
 */

import type { CachedEncryptedFile, UUID, VaultMeta } from '../types';

export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  /** Önekle başlayan tüm anahtarlar. */
  keys(prefix?: string): Promise<string[]>;
}

/** Testler ve geçici kullanım için bellek-içi uygulama. */
export class MemoryStore implements KeyValueStore {
  readonly #m = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | undefined> {
    const v = this.#m.get(key);
    return v === undefined ? undefined : (structuredClone(v) as T);
  }
  async set<T>(key: string, value: T): Promise<void> {
    this.#m.set(key, structuredClone(value));
  }
  async remove(key: string): Promise<void> {
    this.#m.delete(key);
  }
  async keys(prefix = ''): Promise<string[]> {
    return [...this.#m.keys()].filter((k) => k.startsWith(prefix));
  }
}

const ENTRY_PREFIX = 'cache:vault:';
const META_KEY = 'cache:meta';
const META_SHA_KEY = 'cache:meta:sha';

/** Şifreli .enc dosyalarının yerel (offline) önbelleği. */
export class EncryptedCache {
  constructor(private readonly store: KeyValueStore) {}

  get(id: UUID): Promise<CachedEncryptedFile | undefined> {
    return this.store.get<CachedEncryptedFile>(ENTRY_PREFIX + id);
  }

  put(entry: CachedEncryptedFile): Promise<void> {
    return this.store.set(ENTRY_PREFIX + entry.id, entry);
  }

  remove(id: UUID): Promise<void> {
    return this.store.remove(ENTRY_PREFIX + id);
  }

  async all(): Promise<CachedEncryptedFile[]> {
    const keys = await this.store.keys(ENTRY_PREFIX);
    const items = await Promise.all(keys.map((k) => this.store.get<CachedEncryptedFile>(k)));
    return items.filter((x): x is CachedEncryptedFile => x !== undefined);
  }

  getMeta(): Promise<VaultMeta | undefined> {
    return this.store.get<VaultMeta>(META_KEY);
  }

  async putMeta(meta: VaultMeta, sha: string | null): Promise<void> {
    await this.store.set(META_KEY, meta);
    await this.store.set(META_SHA_KEY, sha);
  }

  async getMetaSha(): Promise<string | null> {
    return (await this.store.get<string | null>(META_SHA_KEY)) ?? null;
  }
}
