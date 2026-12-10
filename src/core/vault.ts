/**
 * Kasa iş mantığı: kilit açma, kayıt CRUD, arama, URL eşleştirme, senkron.
 *
 * Çözülmüş kayıtlar yalnızca bu nesnenin belleğinde yaşar. Diske/önbelleğe
 * giden her şey EncryptedFile'dır.
 */

import {
  CryptoError,
  checkVerifier,
  createKdfParams,
  createVerifier,
  decryptJson,
  deriveKeyFromParams,
  encryptJson,
  randomUUID,
} from './crypto';
import type { EncryptedCache } from './storage/adapter';
import type { RemoteBackend } from './storage/backend';
import { SyncEngine, type ConflictResolver, type SyncReport } from './storage/sync';
import {
  ENCRYPTED_FILE_VERSION,
  type Base64,
  type EncryptedFile,
  type UUID,
  type VaultEntry,
  type VaultEntryInput,
  type VaultMeta,
} from './types';
import { matchUrl, type MatchQuality, type UrlMatchMode } from './url';
import { mergeEntries } from './duplicates';
import { isEntryIcon, siteHost } from './site-icon';

export class WrongPasswordError extends Error {
  constructor() {
    super('Master password hatalı.');
    this.name = 'WrongPasswordError';
  }
}

export class VaultNotFoundError extends Error {
  constructor() {
    super('Bu repoda kasa bulunamadı.');
    this.name = 'VaultNotFoundError';
  }
}

export interface UnlockOptions {
  /** true → anahtar oturum belleğine aktarılabilir (bkz. exportRawKey). */
  readonly extractable?: boolean;
}

export interface MatchedEntry {
  readonly entry: VaultEntry;
  readonly quality: Exclude<MatchQuality, 'none'>;
}

const nowIso = (): string => new Date().toISOString();

function sanitizeInput(input: VaultEntryInput): VaultEntryInput {
  const title = input.title.trim();
  if (!title) throw new TypeError('Başlık boş olamaz.');
  return {
    ...input,
    title,
    username: input.username.trim(),
    ...(input.email !== undefined ? { email: input.email.trim() } : {}),
    urls: input.urls.map((u) => u.trim()).filter(Boolean),
    tags: [...new Set(input.tags.map((t) => t.trim()).filter(Boolean))],
  };
}

/** The site's icon follows the entry until its main address moves to another site. */
function keepIcon(prev: VaultEntry, next: VaultEntryInput): VaultEntryInput {
  if (next.icon !== undefined || !prev.icon || siteHost(prev.urls[0]) !== siteHost(next.urls[0])) return next;
  return { ...next, icon: prev.icon };
}

export class Vault {
  #mutationRevision = 0;
  readonly #changeListeners = new Set<() => void>();

  /** Notify platform sync schedulers after an encrypted local mutation. */
  onChange(listener: () => void): () => void {
    this.#changeListeners.add(listener);
    return () => { this.#changeListeners.delete(listener); };
  }

  #changed(): void { for (const listener of this.#changeListeners) listener(); }
  readonly #key: CryptoKey;
  readonly #salt: Base64;
  readonly #engine: SyncEngine;
  readonly #entries = new Map<UUID, VaultEntry>();
  #locked = false;

  private constructor(key: CryptoKey, salt: Base64, client: RemoteBackend | null, cache: EncryptedCache) {
    this.#key = key;
    this.#salt = salt;
    this.#engine = new SyncEngine(client, cache, this.#resolveByUpdatedAt);
  }

  // -------------------------------------------------------------------------
  // Oluşturma / kilit açma
  // -------------------------------------------------------------------------

  /** Önce uzaktan, çevrimdışıysa önbellekten meta'yı yükler. */
  static async loadMeta(client: RemoteBackend | null, cache: EncryptedCache): Promise<VaultMeta | null> {
    return new SyncEngine(client, cache).loadMeta();
  }

  /** Repoda yeni kasa oluşturur. Repoda zaten kasa varsa hata verir. */
  static async create(
    masterPassword: string,
    client: RemoteBackend | null,
    cache: EncryptedCache,
    opts: UnlockOptions = {},
  ): Promise<Vault> {
    if (client && (await client.getMeta()) !== null) {
      throw new Error('Bu repoda zaten bir kasa var. Kilit açmayı kullanın.');
    }
    const kdf = createKdfParams();
    const key = await deriveKeyFromParams(masterPassword, kdf, opts.extractable ?? false);
    const meta: VaultMeta = {
      v: ENCRYPTED_FILE_VERSION,
      kdf,
      verifier: await createVerifier(key, kdf.salt),
      createdAt: nowIso(),
    };
    await new SyncEngine(client, cache).saveMeta(meta);
    return new Vault(key, kdf.salt, client, cache);
  }

  static async unlock(
    masterPassword: string,
    meta: VaultMeta,
    client: RemoteBackend | null,
    cache: EncryptedCache,
    opts: UnlockOptions = {},
  ): Promise<Vault> {
    const key = await deriveKeyFromParams(masterPassword, meta.kdf, opts.extractable ?? false);
    if (!(await checkVerifier(key, meta.verifier))) throw new WrongPasswordError();
    const v = new Vault(key, meta.kdf.salt, client, cache);
    await v.#loadFromCache();
    return v;
  }

  /** Oturumdan geri yüklenen anahtar ile (PBKDF2 tekrarı olmadan) açar. */
  static async fromKey(
    key: CryptoKey,
    meta: VaultMeta,
    client: RemoteBackend | null,
    cache: EncryptedCache,
  ): Promise<Vault> {
    if (!(await checkVerifier(key, meta.verifier))) throw new WrongPasswordError();
    const v = new Vault(key, meta.kdf.salt, client, cache);
    await v.#loadFromCache();
    return v;
  }

  get key(): CryptoKey {
    this.#assertOpen();
    return this.#key;
  }

  get salt(): Base64 {
    return this.#salt;
  }

  // -------------------------------------------------------------------------
  // Genel amaçlı şifreleme (ör. GitHub token'ını yerelde şifreli saklamak)
  // -------------------------------------------------------------------------

  encrypt<T>(value: T): Promise<EncryptedFile> {
    this.#assertOpen();
    return encryptJson(this.#key, this.#salt, value);
  }

  decrypt<T>(file: EncryptedFile): Promise<T> {
    this.#assertOpen();
    return decryptJson<T>(this.#key, file);
  }

  // -------------------------------------------------------------------------
  // Okuma
  // -------------------------------------------------------------------------

  list(): VaultEntry[] {
    this.#assertOpen();
    return [...this.#entries.values()]
      .filter((e) => !e.deletedAt)
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title, 'tr'));
  }

  listTrash(): VaultEntry[] {
    this.#assertOpen();
    return [...this.#entries.values()]
      .filter((e) => Boolean(e.deletedAt))
      .sort((a, b) => (b.deletedAt ?? '').localeCompare(a.deletedAt ?? ''));
  }

  get(id: UUID): VaultEntry | undefined {
    this.#assertOpen();
    return this.#entries.get(id);
  }

  search(query: string): VaultEntry[] {
    const q = query.trim().toLocaleLowerCase('tr');
    if (!q) return this.list();
    return this.list().filter((e) =>
      [e.title, e.username, e.email ?? '', e.notes, ...e.urls, ...e.tags].some((f) => f.toLocaleLowerCase('tr').includes(q)),
    );
  }

  /**
   * Sayfa URL'sine uyan kayıtlar; tam host eşleşmeleri önce. Each entry uses its own matchMode;
   * entries without one use `defaultMode` ('host' unless the user chose whole-domain matching).
   */
  matchForUrl(pageUrl: string, defaultMode: UrlMatchMode = 'host'): MatchedEntry[] {
    const out: MatchedEntry[] = [];
    for (const entry of this.list()) {
      const best = entryMatch(entry, pageUrl, defaultMode);
      if (best !== 'none') out.push({ entry, quality: best });
    }
    return out.sort((a, b) => Number(b.quality === 'exact') - Number(a.quality === 'exact'));
  }

  // -------------------------------------------------------------------------
  // Yazma (önce yerel önbellek; senkron ayrı)
  // -------------------------------------------------------------------------

  async add(input: VaultEntryInput): Promise<VaultEntry> {
    this.#assertOpen();
    const ts = nowIso();
    const entry: VaultEntry = { ...sanitizeInput(input), id: randomUUID() as UUID, createdAt: ts, updatedAt: ts };
    await this.#persist(entry);
    return entry;
  }

  async update(id: UUID, input: VaultEntryInput): Promise<VaultEntry> {
    this.#assertOpen();
    const prev = this.#entries.get(id);
    if (!prev) throw new Error('Kayıt bulunamadı.');
    const ts = nowIso();
    const clean = keepIcon(prev, sanitizeInput(input));
    let passwordHistory = prev.passwordHistory;
    if (prev.password && prev.password !== clean.password) {
      passwordHistory = [{ password: prev.password, changedAt: ts }, ...(prev.passwordHistory ?? [])].slice(0, 10);
    }
    const entry: VaultEntry = {
      ...clean,
      id,
      createdAt: prev.createdAt,
      updatedAt: ts,
      ...(passwordHistory ? { passwordHistory } : {}),
      ...(prev.deletedAt ? { deletedAt: prev.deletedAt } : {}),
    };
    await this.#persist(entry);
    return entry;
  }

  /**
   * Saves (or clears) an entry's site icon. It is not an edit by the user, so `updatedAt` stays:
   * lists sorted by change date do not move.
   */
  async setIcon(id: UUID, icon: string | null): Promise<void> {
    this.#assertOpen();
    const prev = this.#entries.get(id);
    if (!prev) throw new Error('Kayıt bulunamadı.');
    if (icon !== null && !isEntryIcon(icon)) throw new TypeError('Invalid icon.');
    if ((prev.icon ?? null) === icon) return;
    const { icon: _old, ...rest } = prev;
    await this.#persist(icon === null ? rest : { ...rest, icon });
  }

  /**
   * Merges `otherIds` into `keepId` (see mergeEntries): the kept entry gets every password, TOTP,
   * passkey, URL and note; the others go to the trash, where they can still be restored.
   */
  async merge(keepId: UUID, otherIds: readonly UUID[]): Promise<VaultEntry> {
    this.#assertOpen();
    const keep = this.#entries.get(keepId);
    if (!keep || keep.deletedAt) throw new Error('Kayıt bulunamadı.');
    const others = [...new Set(otherIds)]
      .filter((id) => id !== keepId)
      .map((id) => {
        const e = this.#entries.get(id);
        if (!e || e.deletedAt) throw new Error('Kayıt bulunamadı.');
        return e;
      });
    if (others.length === 0) return keep;
    const ts = nowIso();
    const merged = mergeEntries(keep, others, ts);
    await this.#persist(merged);
    for (const o of others) await this.#persist({ ...o, deletedAt: ts, updatedAt: ts });
    return merged;
  }

  async trash(id: UUID): Promise<VaultEntry> {
    this.#assertOpen();
    const prev = this.#entries.get(id);
    if (!prev) throw new Error('Kayıt bulunamadı.');
    const ts = nowIso();
    const entry: VaultEntry = { ...prev, deletedAt: ts, updatedAt: ts };
    await this.#persist(entry);
    return entry;
  }

  async restore(id: UUID): Promise<VaultEntry> {
    this.#assertOpen();
    const prev = this.#entries.get(id);
    if (!prev) throw new Error('Kayıt bulunamadı.');
    const { deletedAt: _d, ...rest } = prev;
    const entry: VaultEntry = { ...rest, updatedAt: nowIso() };
    await this.#persist(entry);
    return entry;
  }

  async remove(id: UUID): Promise<void> {
    this.#assertOpen();
    this.#mutationRevision++;
    await this.#engine.deleteLocal(id);
    this.#mutationRevision++;
    this.#entries.delete(id);
    this.#changed();
  }

  /** Kasayı yeni bir master password ile yeniden şifreler ve meta.json'ı günceller. */
  async rekey(
    newMasterPassword: string,
    client: RemoteBackend | null,
    cache: EncryptedCache,
  ): Promise<{ vault: Vault; meta: VaultMeta; key: CryptoKey }> {
    this.#assertOpen();
    const kdf = createKdfParams();
    const newKey = await deriveKeyFromParams(newMasterPassword, kdf, true);
    const meta: VaultMeta = {
      v: ENCRYPTED_FILE_VERSION,
      kdf,
      verifier: await createVerifier(newKey, kdf.salt),
      createdAt: nowIso(),
    };
    const engine = new SyncEngine(client, cache, this.#resolveByUpdatedAt);
    await engine.saveMeta(meta);
    for (const entry of this.#entries.values()) {
      await engine.saveLocal(entry.id, await encryptJson(newKey, kdf.salt, entry));
    }
    const next = await Vault.fromKey(newKey, meta, client, cache);
    return { vault: next, meta, key: newKey };
  }

  async sync(): Promise<SyncReport> {
    this.#assertOpen();
    const revision = this.#mutationRevision;
    const report = await this.#engine.sync();
    if (!this.#locked && revision === this.#mutationRevision) await this.#loadFromCache();
    return report;
  }

  /** Bellekteki çözülmüş verileri bırakır. Nesne bundan sonra kullanılamaz. */
  lock(): void {
    this.#entries.clear();
    this.#changeListeners.clear();
    this.#locked = true;
  }

  get isLocked(): boolean {
    return this.#locked;
  }

  // -------------------------------------------------------------------------
  // İç
  // -------------------------------------------------------------------------

  #assertOpen(): void {
    if (this.#locked) throw new Error('Kasa kilitli.');
  }

  async #persist(entry: VaultEntry): Promise<void> {
    this.#mutationRevision++;
    const file = await encryptJson(this.#key, this.#salt, entry);
    await this.#engine.saveLocal(entry.id, file);
    this.#mutationRevision++;
    this.#entries.set(entry.id, entry);
    this.#changed();
  }

  async #loadFromCache(): Promise<void> {
    const revision = this.#mutationRevision;
    const files = await this.#engine.listLocal();
    const next = new Map<UUID, VaultEntry>();
    for (const f of files) {
      try {
        const e = await decryptJson<VaultEntry>(this.#key, f.file);
        if (e.id === f.id) next.set(f.id, e);
      } catch (err) {
        // Başka anahtarla şifrelenmiş veya bozuk dosya: atla, kasayı bozma.
        if (!(err instanceof CryptoError)) throw err;
      }
    }
    if (this.#locked || revision !== this.#mutationRevision) return;
    this.#entries.clear();
    for (const [k, v] of next) this.#entries.set(k, v);
  }

  /** Çakışmada çözüp updatedAt'i yeni olan kazanır; silme vs. düzenlemede düzenleme kazanır. */
  readonly #resolveByUpdatedAt: ConflictResolver = async (_id, local, remote) => {
    if (!remote) return 'local';
    if (!local) return 'remote'; // yerelde silindi, uzakta düzenlendi → veriyi koru
    try {
      const [l, r] = await Promise.all([
        decryptJson<VaultEntry>(this.#key, local),
        decryptJson<VaultEntry>(this.#key, remote),
      ]);
      return Date.parse(r.updatedAt) > Date.parse(l.updatedAt) ? 'remote' : 'local';
    } catch {
      return 'local';
    }
  };
}

/** How well one entry matches a page, using the entry's own matchMode or the default. */
export function entryMatch(entry: Pick<VaultEntry, 'urls' | 'matchMode'>, pageUrl: string, defaultMode: UrlMatchMode = 'host'): MatchQuality {
  const mode = entry.matchMode ?? defaultMode;
  let best: MatchQuality = 'none';
  for (const u of entry.urls) {
    const q = matchUrl(u, pageUrl, mode);
    if (q === 'exact') return 'exact';
    if (q === 'domain') best = 'domain';
  }
  return best;
}

/** Boş bir giriş şablonu (UI formları için). */
export function emptyEntryInput(): VaultEntryInput {
  return { title: '', username: '', password: '', urls: [], notes: '', tags: [], customFields: [], favorite: false };
}
