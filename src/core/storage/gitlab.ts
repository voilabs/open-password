/**
 * GitLab (gitlab.com veya kendi sunucunuz) depolama arka ucu — REST API v4.
 *
 * Sürüm kimliği: dosyanın blob kimliği. GitLab yazmada blob değil commit kimliği
 * (last_commit_id) beklediği için her yazmadan önce HEAD ile güncel blob/commit okunur;
 * blob beklenenden farklıysa CONFLICT. last_commit_id gönderildiği için GitLab da
 * araya giren değişikliği reddeder.
 */

import { base64ToBytes } from '../crypto';
import type { EncryptedFile, GitLabConfig, UUID, VaultMeta } from '../types';
import {
  ENC_NAME_RE,
  META_PATH,
  StorageError,
  VAULT_DIR,
  defaultFetch,
  entryPath,
  httpError,
  isUUID,
  parseEntryJson,
  parseMetaJson,
  safeFetch,
  type FetchLike,
  type RemoteBackend,
  type RemoteFile,
} from './backend';

const dec = new TextDecoder('utf-8', { fatal: true });

export function validateGitLabConfig(cfg: GitLabConfig): void {
  let u: URL;
  try {
    u = new URL(cfg.baseUrl);
  } catch {
    throw new StorageError('GitLab adresi geçersiz.', 'INVALID_CONFIG');
  }
  if (u.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) {
    throw new StorageError('GitLab adresi https:// olmalı.', 'INVALID_CONFIG');
  }
  if (!/^([\w.-]+\/)+[\w.-]+$|^\d+$/.test(cfg.project)) throw new StorageError('Proje "grup/proje" veya sayısal kimlik olmalı.', 'INVALID_CONFIG');
  if (cfg.token.length < 20) throw new StorageError('Geçersiz GitLab token.', 'INVALID_CONFIG');
  if (!/^[A-Za-z0-9._/-]{1,255}$/.test(cfg.branch)) throw new StorageError('Geçersiz branch adı.', 'INVALID_CONFIG');
}

export class GitLabBackend implements RemoteBackend {
  readonly #cfg: GitLabConfig;
  readonly #fetch: FetchLike;
  readonly #api: string;

  constructor(cfg: GitLabConfig, fetchImpl?: FetchLike) {
    validateGitLabConfig(cfg);
    this.#cfg = cfg;
    this.#fetch = fetchImpl ?? defaultFetch();
    this.#api = `${cfg.baseUrl.replace(/\/+$/, '')}/api/v4/projects/${encodeURIComponent(cfg.project)}`;
  }

  get label(): string {
    const host = new URL(this.#cfg.baseUrl).hostname;
    return `GitLab · ${host === 'gitlab.com' ? '' : `${host}/`}${this.#cfg.project}`;
  }

  async #req(method: string, path: string, body?: unknown): Promise<Response> {
    const res = await safeFetch(
      this.#fetch,
      `${this.#api}${path}`,
      {
        method,
        headers: { 'PRIVATE-TOKEN': this.#cfg.token, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      },
      'GitLab',
    );
    // GitLab "dosya zaten var / değişmiş" durumlarını 400 ile bildirir
    if (res.status === 400 && method !== 'GET' && method !== 'HEAD') throw new StorageError('Uzak dosya değişmiş (sürüm çakışması).', 'CONFLICT', 400);
    if (!res.ok) throw httpError(res.status, 'GitLab', res.headers);
    return res;
  }

  #file(path: string): string {
    return `/repository/files/${encodeURIComponent(path)}`;
  }

  #ref(): string {
    return `ref=${encodeURIComponent(this.#cfg.branch)}`;
  }

  /** Dosyanın güncel blob ve commit kimliği; yoksa null. */
  async #head(path: string): Promise<{ blob: string; commit: string } | null> {
    try {
      const res = await this.#req('HEAD', `${this.#file(path)}?${this.#ref()}`);
      const blob = res.headers.get('x-gitlab-blob-id');
      const commit = res.headers.get('x-gitlab-last-commit-id');
      if (!blob || !commit) throw new StorageError('GitLab dosya başlıkları okunamadı.', 'INVALID_RESPONSE');
      return { blob, commit };
    } catch (e) {
      if (e instanceof StorageError && e.code === 'NOT_FOUND') return null;
      throw e;
    }
  }

  async checkAccess(): Promise<{ canWrite: boolean; warning?: string }> {
    const res = await this.#req('GET', '');
    const p = (await res.json()) as {
      visibility?: string;
      permissions?: { project_access?: { access_level?: number } | null; group_access?: { access_level?: number } | null };
    };
    if (p.visibility && p.visibility !== 'private') throw new StorageError('Güvenlik için proje PRIVATE olmalı.', 'FORBIDDEN');
    const level = Math.max(p.permissions?.project_access?.access_level ?? 0, p.permissions?.group_access?.access_level ?? 0);
    return { canWrite: level >= 30 }; // 30 = Developer
  }

  async listEntries(): Promise<Map<UUID, string>> {
    const out = new Map<UUID, string>();
    for (let page = 1; page < 100; page++) {
      let res: Response;
      try {
        res = await this.#req('GET', `/repository/tree?path=${VAULT_DIR}&${this.#ref()}&per_page=100&page=${page}`);
      } catch (e) {
        if (e instanceof StorageError && e.code === 'NOT_FOUND') return out; // boş proje / klasör yok
        throw e;
      }
      const items = (await res.json()) as Array<{ id: string; name: string; type: string }>;
      for (const it of items) {
        const id = it.type === 'blob' ? ENC_NAME_RE.exec(it.name)?.[1]?.toLowerCase() : undefined;
        if (id && isUUID(id)) out.set(id, it.id);
      }
      const next = res.headers.get('x-next-page');
      if (!next || items.length === 0) break;
    }
    return out;
  }

  async #getText(path: string): Promise<RemoteFile<string> | null> {
    try {
      const res = await this.#req('GET', `${this.#file(path)}?${this.#ref()}`);
      const d = (await res.json()) as { content?: string; encoding?: string; blob_id?: string };
      if (d.encoding !== 'base64' || typeof d.content !== 'string' || !d.blob_id) {
        throw new StorageError('Beklenmeyen GitLab dosya yanıtı.', 'INVALID_RESPONSE');
      }
      return { value: dec.decode(base64ToBytes(d.content)), sha: d.blob_id };
    } catch (e) {
      if (e instanceof StorageError && e.code === 'NOT_FOUND') return null;
      throw e;
    }
  }

  async #putText(path: string, text: string, sha: string | null, message: string): Promise<string> {
    const body = { branch: this.#cfg.branch, content: text, encoding: 'text', commit_message: message };
    if (sha === null) {
      await this.#req('POST', this.#file(path), body); // varsa 400 → CONFLICT
    } else {
      const cur = await this.#head(path);
      if (!cur || cur.blob !== sha) throw new StorageError('Uzak dosya değişmiş (sürüm çakışması).', 'CONFLICT');
      await this.#req('PUT', this.#file(path), { ...body, last_commit_id: cur.commit });
    }
    const after = await this.#head(path);
    if (!after) throw new StorageError('GitLab yazma doğrulanamadı.', 'INVALID_RESPONSE');
    return after.blob;
  }

  async getEntry(id: UUID): Promise<RemoteFile<EncryptedFile> | null> {
    const f = await this.#getText(entryPath(id));
    return f ? { value: parseEntryJson(id, f.value), sha: f.sha } : null;
  }

  putEntry(id: UUID, file: EncryptedFile, sha: string | null): Promise<string> {
    return this.#putText(entryPath(id), JSON.stringify(file), sha, `vault: ${sha ? 'update' : 'add'} ${id}`);
  }

  async deleteEntry(id: UUID, sha: string): Promise<void> {
    const path = entryPath(id);
    const cur = await this.#head(path);
    if (!cur) return;
    if (cur.blob !== sha) throw new StorageError('Uzak dosya değişmiş (sürüm çakışması).', 'CONFLICT');
    await this.#req('DELETE', this.#file(path), { branch: this.#cfg.branch, commit_message: `vault: delete ${id}`, last_commit_id: cur.commit });
  }

  async getMeta(): Promise<RemoteFile<VaultMeta> | null> {
    const f = await this.#getText(META_PATH);
    return f ? { value: parseMetaJson(f.value), sha: f.sha } : null;
  }

  putMeta(meta: VaultMeta, sha: string | null): Promise<string> {
    return this.#putText(META_PATH, JSON.stringify(meta, null, 2), sha, 'vault: update meta');
  }
}
