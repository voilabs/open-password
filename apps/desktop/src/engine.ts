/**
 * Çalışma ortamından bağımsız kasa motoru: CLI (Node) ve masaüstü uygulaması (Tauri webview) aynı
 * kodu kullanır. Eklentiyle aynı düzen: her kasanın şifreli önbelleği ve kasa anahtarıyla şifrelenmiş
 * depolama ayarı (token/parola) ayrı bir önekte durur; düz metin hiçbir yere yazılmaz.
 */
import { EncryptedCache, MemoryStore, type KeyValueStore } from '../../../src/core/storage/adapter';
import { createBackend, normalizeStorageConfig } from '../../../src/core/storage';
import { cameDown } from '../../../src/core/storage/sync';
import type { FetchLike } from '../../../src/core/storage/backend';
import { CryptoError, decryptJson, deriveKeyFromParams, encryptJson } from '../../../src/core/crypto';
import { Vault, WrongPasswordError } from '../../../src/core/vault';
import type { EncryptedFile, StorageConfig, VaultMeta } from '../../../src/core/types';

export { WrongPasswordError };

export interface VaultRecord {
  readonly id: string;
  readonly name: string;
  readonly kind: StorageConfig['kind'];
  readonly label: string;
}

const LIST = 'vaults:list';

/** Depolamanın kısa, İngilizce etiketi (token gibi gizli alanlar içermez). */
export function describeStorage(cfg: StorageConfig): string {
  switch (cfg.kind) {
    case 'local': return 'this device';
    case 'github': return `github: ${cfg.repo}`;
    case 'gitlab': return `gitlab: ${cfg.project}`;
    case 'webdav': return `webdav: ${new URL(cfg.url).host}`;
    case 'desktop': return `desktop app: ${cfg.url}`;
  }
}
const CFG = 'cfg:storage';
/** Set until a connected vault has come down for the first time. */
const FIRST_SYNC = 'cfg:firstSync';

/** Bir anahtar-değer deposunu tek bir kasanın önekiyle sınırlar. */
export class PrefixedStore implements KeyValueStore {
  constructor(private readonly base: KeyValueStore, private readonly prefix: string) {}
  get<T>(key: string): Promise<T | undefined> { return this.base.get<T>(this.prefix + key); }
  set<T>(key: string, value: T): Promise<void> { return this.base.set(this.prefix + key, value); }
  remove(key: string): Promise<void> { return this.base.remove(this.prefix + key); }
  async keys(prefix = ''): Promise<string[]> {
    return (await this.base.keys(this.prefix + prefix)).map((k) => k.slice(this.prefix.length));
  }
}

export interface OpenVault {
  readonly record: VaultRecord;
  readonly vault: Vault;
  readonly config: StorageConfig;
  /** Its entries have not come down yet: call `firstSync` and show that, not an empty vault. */
  readonly firstSync?: boolean;
}

export class Engine {
  constructor(private readonly store: KeyValueStore, private readonly fetchImpl?: FetchLike) {}

  #scope(id: string): KeyValueStore { return new PrefixedStore(this.store, `v:${id}:`); }

  async list(): Promise<VaultRecord[]> { return (await this.store.get<VaultRecord[]>(LIST)) ?? []; }

  async find(nameOrId: string | undefined): Promise<VaultRecord> {
    const all = await this.list();
    if (!all.length) throw new Error('No vault yet. Create one first.');
    if (!nameOrId) return all[0]!;
    const q = nameOrId.toLowerCase();
    const hit = all.find((v) => v.id === nameOrId) ?? all.find((v) => v.name.toLowerCase() === q);
    if (!hit) throw new Error(`Vault not found: ${nameOrId}`);
    return hit;
  }

  async #save(list: VaultRecord[]): Promise<void> { await this.store.set(LIST, list); }

  /**
   * Yeni bir kasa oluşturur (`mode: 'create'`) ya da depolamada zaten duran bir kasaya bağlanır
   * (`mode: 'connect'`). Bağlanırken meta uzaktan okunur ve ana parola doğrulanır.
   * `leaveFirstSync`: the caller downloads the entries itself, with `firstSync`.
   */
  async add(name: string, password: string, raw: StorageConfig, mode: 'create' | 'connect', opts: { leaveFirstSync?: boolean } = {}): Promise<OpenVault> {
    const cfg = normalizeStorageConfig(raw);
    const clean = name.trim() || 'Vault';
    const all = await this.list();
    if (all.some((v) => v.name.toLowerCase() === clean.toLowerCase())) throw new Error(`A vault named "${clean}" already exists.`);
    const id = crypto.randomUUID();
    const scope = this.#scope(id);
    const cache = new EncryptedCache(scope);
    const backend = createBackend(cfg, this.fetchImpl);
    let vault: Vault;
    let meta: VaultMeta | null;
    if (mode === 'create') {
      if (cfg.kind === 'local' || !backend) {
        if (password.length < 12) throw new Error('The master password must be at least 12 characters.');
      }
      vault = await Vault.create(password, backend, cache, { extractable: true });
      meta = (await cache.getMeta()) ?? null;
    } else {
      if (!backend) throw new Error('Connecting needs a remote storage.');
      meta = await Vault.loadMeta(backend, cache);
      if (!meta) throw new Error('No vault was found in that storage.');
      vault = await Vault.unlock(password, meta, backend, cache, { extractable: true });
      await scope.set(FIRST_SYNC, true);
    }
    if (!meta) throw new Error('Vault metadata is missing.');
    await scope.set(CFG, await encryptJson(vault.key, meta.kdf.salt, cfg));
    const record: VaultRecord = { id, name: clean, kind: cfg.kind, label: describeStorage(cfg) };
    await this.#save([...all, record]);
    return this.#opened({ record, vault, config: cfg }, opts);
  }

  /** Downloads a newly connected vault. @returns why nothing came down, or null when it did */
  async firstSync(open: OpenVault): Promise<string | null> {
    const report = await open.vault.sync();
    if (!cameDown(report)) return report.errors[0]!.message;
    await this.#scope(open.record.id).remove(FIRST_SYNC);
    return null;
  }

  async #opened(open: OpenVault, opts: { leaveFirstSync?: boolean }): Promise<OpenVault> {
    if (!(await this.#scope(open.record.id).get<boolean>(FIRST_SYNC))) return open;
    if (!opts.leaveFirstSync) await this.firstSync(open).catch(() => undefined);
    return { ...open, firstSync: opts.leaveFirstSync === true };
  }

  /** Ana parolayla kasayı açar, ayarı çözer ve (varsa) uzak depolamayla eşitler. */
  async open(record: VaultRecord, password: string, opts: { sync?: boolean; leaveFirstSync?: boolean } = {}): Promise<OpenVault> {
    const scope = this.#scope(record.id);
    const cache = new EncryptedCache(scope);
    const meta = await cache.getMeta();
    if (!meta) throw new Error('This vault has no local copy. Remove it and connect again.');
    const key = await deriveKeyFromParams(password, meta.kdf, true);
    const enc = await scope.get<EncryptedFile>(CFG);
    if (!enc) throw new Error('Storage settings are missing for this vault.');
    let cfg: StorageConfig;
    try {
      cfg = normalizeStorageConfig(await decryptJson<StorageConfig>(key, enc));
    } catch (e) {
      if (e instanceof CryptoError) throw new WrongPasswordError();
      throw e;
    }
    const vault = await Vault.fromKey(key, meta, createBackend(cfg, this.fetchImpl), cache);
    const open: OpenVault = { record, vault, config: cfg };
    if (opts.sync === false || cfg.kind === 'local') return open;
    if (await scope.get<boolean>(FIRST_SYNC)) return this.#opened(open, opts);
    await vault.sync().catch(() => undefined);
    return open;
  }

  async rename(id: string, name: string): Promise<void> {
    const clean = name.trim();
    if (!clean) throw new Error('Name cannot be empty.');
    await this.#save((await this.list()).map((v) => (v.id === id ? { ...v, name: clean } : v)));
  }

  /** Enable folder sharing for the same vault identity; retain its encrypted offline cache. */
  async shareLocal(session: OpenVault, config: Extract<StorageConfig, { kind: 'desktop' }>): Promise<OpenVault> {
    if (session.config.kind !== 'local') throw new Error('Only an app-local vault can be shared this way.');
    const backend = createBackend(config, this.fetchImpl)!;
    await backend.checkAccess();
    if (await backend.getMeta() || (await backend.listEntries()).size) throw new Error('The selected folder already contains vault data. Choose an empty folder; existing data will not be overwritten.');
    const source = new EncryptedCache(this.#scope(session.record.id));
    const meta = await source.getMeta();
    if (!meta) throw new Error('Local vault metadata is missing.');
    // Verify the current session before publishing anything.
    const check = await Vault.fromKey(session.vault.key, meta, null, source);
    check.lock();
    const id = session.record.id;
    const scope = this.#scope(id);
    const cache = new EncryptedCache(new MemoryStore());
    for (const entry of await source.all()) {
      if (entry.deleted) continue;
      const sha = await backend.putEntry(entry.id, entry.file, null);
      await cache.put({ ...entry, sha, dirty: false });
    }
    // Publish metadata last: the extension cannot open a partially copied vault.
    const sha = await backend.putMeta(meta, null);
    await cache.putMeta(meta, sha);
    await scope.set(CFG, await encryptJson(session.vault.key, meta.kdf.salt, config));
    const all = await this.list();
    const record: VaultRecord = { id, name: session.record.name, kind: 'desktop', label: describeStorage(config) };
    for (const entry of await cache.all()) await source.put(entry);
    await source.putMeta(meta, sha);
    const vault = await Vault.fromKey(session.vault.key, meta, backend, source);
    await this.#save(all.map(existing => existing.id === id ? record : existing));
    return { record, vault, config };
  }

  /** Kasayı bu cihazdan kaldırır (uzak depolamadaki dosyalara dokunmaz). */
  async remove(id: string): Promise<void> {
    const scope = this.#scope(id);
    for (const k of await scope.keys()) await scope.remove(k);
    await this.#save((await this.list()).filter((v) => v.id !== id));
  }
}
