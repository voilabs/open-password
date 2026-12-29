/**
 * Çevrimdışı-öncelikli senkronizasyon motoru. Herhangi bir RemoteBackend ile
 * (GitHub, GitLab, WebDAV) çalışır; backend null ise yalnızca yerel kasa (senkron yok).
 */

import type { CachedEncryptedFile, EncryptedFile, UUID, VaultMeta } from '../types';
import type { EncryptedCache } from './adapter';
import { StorageError, type RemoteBackend } from './backend';

// ---------------------------------------------------------------------------
// Senkronizasyon motoru (offline-first)
// ---------------------------------------------------------------------------

/**
 * Çakışma çözücü: aynı kayıt hem yerelde hem uzakta değiştiyse çağrılır.
 * Kayıtlar şifreli olduğundan çağıran taraf (kasa katmanı) çözüp
 * updatedAt'e göre karar verebilir. Varsayılan: yerel kazanır.
 */
export type ConflictResolver = (
  id: UUID,
  local: EncryptedFile | null,
  remote: EncryptedFile | null,
) => Promise<'local' | 'remote'>;

export interface SyncReport {
  readonly pulled: UUID[];
  readonly pushed: UUID[];
  readonly deletedRemote: UUID[];
  readonly deletedLocal: UUID[];
  readonly conflicts: UUID[];
  readonly errors: Array<{ id: UUID; message: string }>;
}

/** False when every download was refused (a rate limit, say): a newly connected vault is then still empty. */
export const cameDown = (r: SyncReport): boolean => r.errors.length === 0 || r.pulled.length > 0;

const nowIso = (): string => new Date().toISOString();

export class SyncEngine {
  #running: Promise<SyncReport> | null = null;

  constructor(
    private readonly client: RemoteBackend | null,
    private readonly cache: EncryptedCache,
    private readonly resolve: ConflictResolver = async () => 'local',
  ) {}

  #remote(): RemoteBackend {
    if (!this.client) throw new StorageError('Uzak depolama yapılandırılmamış.', 'INVALID_CONFIG');
    return this.client;
  }

  /** Yalnızca yerel kasa mı (senkron yok)? */
  get isLocalOnly(): boolean {
    return this.client === null;
  }

  // ---- Yerel değişiklikler (çevrimdışı çalışır) ----

  async saveLocal(id: UUID, file: EncryptedFile): Promise<void> {
    // A pending push must not mark an edit made during that push as clean.
    if (this.#running) await this.#running.catch(() => undefined);
    const prev = await this.cache.get(id);
    await this.cache.put({ id, file, sha: prev?.sha ?? null, dirty: true, deleted: false, updatedAt: nowIso() });
  }

  async deleteLocal(id: UUID): Promise<void> {
    if (this.#running) await this.#running.catch(() => undefined);
    const prev = await this.cache.get(id);
    if (!prev) return;
    if (prev.sha === null) {
      await this.cache.remove(id); // hiç push edilmemiş → doğrudan sil
      return;
    }
    await this.cache.put({ ...prev, dirty: true, deleted: true, updatedAt: nowIso() });
  }

  async listLocal(): Promise<CachedEncryptedFile[]> {
    return (await this.cache.all()).filter((e) => !e.deleted);
  }

  // ---- Senkronizasyon ----

  /** Eşzamanlı çağrılar aynı çalışmayı paylaşır. */
  sync(): Promise<SyncReport> {
    this.#running ??= this.#sync().finally(() => {
      this.#running = null;
    });
    return this.#running;
  }

  async #sync(): Promise<SyncReport> {
    const r = {
      pulled: [] as UUID[],
      pushed: [] as UUID[],
      deletedRemote: [] as UUID[],
      deletedLocal: [] as UUID[],
      conflicts: [] as UUID[],
      errors: [] as Array<{ id: UUID; message: string }>,
    };

    if (!this.client) return r; // yalnızca yerel kasa: senkron yok
    const remote = await this.client.listEntries(); // ağ hatası → tamamı başarısız
    const locals = await this.cache.all();
    const seen = new Set<UUID>();

    for (const local of locals) {
      seen.add(local.id);
      const remoteSha = remote.get(local.id) ?? null;
      try {
        if (local.dirty) await this.#push(local, remoteSha, r);
        else await this.#pullIfChanged(local, remoteSha, r);
      } catch (e) {
        if (e instanceof StorageError && (e.code === 'NETWORK' || e.code === 'UNAUTHORIZED' || e.code === 'RATE_LIMITED')) {
          throw e; // global hata: senkronu durdur
        }
        r.errors.push({ id: local.id, message: (e as Error).message });
      }
    }

    // Uzakta olup yerelde olmayanlar → çek
    for (const [id] of remote) {
      if (seen.has(id)) continue;
      try {
        const f = await this.#remote().getEntry(id);
        if (f) {
          await this.cache.put({ id, file: f.value, sha: f.sha, dirty: false, deleted: false, updatedAt: nowIso() });
          r.pulled.push(id);
        }
      } catch (e) {
        if (e instanceof StorageError && e.code === 'NETWORK') throw e;
        r.errors.push({ id, message: (e as Error).message });
      }
    }

    return r;
  }

  async #pullIfChanged(local: CachedEncryptedFile, remoteSha: string | null, r: { pulled: UUID[]; deletedLocal: UUID[] }): Promise<void> {
    if (remoteSha === null) {
      if (local.sha !== null) {
        await this.cache.remove(local.id); // başka cihazda silinmiş
        r.deletedLocal.push(local.id);
      }
      return;
    }
    if (remoteSha === local.sha) return;
    const f = await this.#remote().getEntry(local.id);
    if (!f) return;
    await this.cache.put({ ...local, file: f.value, sha: f.sha, dirty: false, updatedAt: nowIso() });
    r.pulled.push(local.id);
  }

  async #push(
    local: CachedEncryptedFile,
    remoteSha: string | null,
    r: { pushed: UUID[]; pulled: UUID[]; deletedRemote: UUID[]; deletedLocal: UUID[]; conflicts: UUID[] },
  ): Promise<void> {
    // Uzak sürüm, son bildiğimizden farklı → çakışma
    const conflict = remoteSha !== local.sha;

    if (local.deleted) {
      if (remoteSha === null) {
        await this.cache.remove(local.id); // zaten uzakta yok
        r.deletedLocal.push(local.id);
        return;
      }
      if (conflict) {
        r.conflicts.push(local.id);
        const remoteFile = await this.#remote().getEntry(local.id);
        if ((await this.resolve(local.id, null, remoteFile?.value ?? null)) === 'remote' && remoteFile) {
          await this.cache.put({ ...local, file: remoteFile.value, sha: remoteFile.sha, dirty: false, deleted: false });
          r.pulled.push(local.id);
          return;
        }
      }
      await this.#remote().deleteEntry(local.id, remoteSha);
      await this.cache.remove(local.id);
      r.deletedRemote.push(local.id);
      return;
    }

    let shaToUse = local.sha;
    if (conflict) {
      r.conflicts.push(local.id);
      const remoteFile = remoteSha ? await this.#remote().getEntry(local.id) : null;
      const winner = await this.resolve(local.id, local.file, remoteFile?.value ?? null);
      if (winner === 'remote') {
        if (remoteFile) {
          await this.cache.put({ ...local, file: remoteFile.value, sha: remoteFile.sha, dirty: false });
          r.pulled.push(local.id);
        } else {
          await this.cache.remove(local.id);
          r.deletedLocal.push(local.id);
        }
        return;
      }
      shaToUse = remoteFile?.sha ?? null;
    }

    const newSha = await this.#remote().putEntry(local.id, local.file, shaToUse);
    await this.cache.put({ ...local, sha: newSha, dirty: false, updatedAt: nowIso() });
    r.pushed.push(local.id);
  }

  // ---- Meta ----

  /** Uzak meta'yı çeker ve önbelleğe yazar; çevrimdışıysa önbellekteki döner. */
  async loadMeta(): Promise<VaultMeta | null> {
    try {
      if (!this.client) return (await this.cache.getMeta()) ?? null;
      const m = await this.client.getMeta();
      if (m) await this.cache.putMeta(m.value, m.sha);
      return m?.value ?? null;
    } catch (e) {
      if (e instanceof StorageError && e.code === 'NETWORK') return (await this.cache.getMeta()) ?? null;
      throw e;
    }
  }

  async saveMeta(meta: VaultMeta): Promise<void> {
    if (!this.client) {
      await this.cache.putMeta(meta, null);
      return;
    }
    const sha = await this.client.putMeta(meta, await this.cache.getMetaSha());
    await this.cache.putMeta(meta, sha);
  }
}
