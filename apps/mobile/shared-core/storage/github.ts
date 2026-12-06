/**
 * GitHub REST API depolama arka ucu.
 *
 * Depo düzeni: vault/meta.json + vault/{uuid}.enc (kayıt başına bir dosya → merge çakışması yok).
 * Tüm yazmalar blob SHA'sı ile yapılır (iyimser eşzamanlılık); uzak dosya değiştiyse CONFLICT.
 * Token asla loglanmaz veya hata mesajlarına eklenmez.
 */

import { base64ToBytes, bytesToBase64 } from '../crypto';
import type { EncryptedFile, GitHubConfig, UUID, VaultMeta } from '../types';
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

// Geriye dönük uyumluluk (eski içe aktarımlar)
export { SyncEngine, type ConflictResolver, type SyncReport } from './sync';
export { isUUID, type FetchLike, type RemoteFile } from './backend';
/** Eski ad; tüm depolama hataları artık StorageError. */
export { StorageError as GitHubError } from './backend';

const API = 'https://api.github.com';
const REPO_RE = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

const enc = new TextEncoder();
const dec = new TextDecoder('utf-8', { fatal: true });
const utf8ToB64 = (s: string): string => bytesToBase64(enc.encode(s));
const b64ToUtf8 = (b64: string): string => dec.decode(base64ToBytes(b64.replace(/\n/g, '')));

export function validateGitHubConfig(cfg: GitHubConfig): void {
  if (!REPO_RE.test(cfg.repo)) throw new StorageError('Repo "kullanici/repo" formatında olmalı.', 'INVALID_CONFIG');
  if (!/^(github_pat_|ghp_|gho_|ghu_)[A-Za-z0-9_]{20,}$/.test(cfg.token)) {
    throw new StorageError('Geçersiz GitHub token formatı.', 'INVALID_CONFIG');
  }
  if (!/^[A-Za-z0-9._/-]{1,255}$/.test(cfg.branch)) throw new StorageError('Geçersiz branch adı.', 'INVALID_CONFIG');
}

interface ContentsFile {
  type: 'file';
  sha: string;
  content?: string;
  encoding?: string;
}

interface TreeResponse {
  truncated: boolean;
  tree: Array<{ path: string; type: string; sha: string }>;
}

export class GitHubClient implements RemoteBackend {
  readonly #cfg: GitHubConfig;
  readonly #fetch: FetchLike;

  constructor(cfg: GitHubConfig, fetchImpl?: FetchLike) {
    validateGitHubConfig(cfg);
    this.#cfg = cfg;
    this.#fetch = fetchImpl ?? defaultFetch();
  }

  get repo(): string {
    return this.#cfg.repo;
  }

  get label(): string {
    return `GitHub · ${this.#cfg.repo}`;
  }

  #headers(json: boolean): Record<string, string> {
    return {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${this.#cfg.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(json ? { 'Content-Type': 'application/json' } : {}),
    };
  }

  async #request<T>(method: string, path: string, body?: unknown): Promise<T | null> {
    const res = await safeFetch(
      this.#fetch,
      `${API}/repos/${this.#cfg.repo}/${path}`,
      { method, headers: this.#headers(body !== undefined), ...(body !== undefined ? { body: JSON.stringify(body) } : {}) },
      'GitHub',
    );
    if (!res.ok) throw httpError(res.status, 'GitHub', res.headers);
    if (res.status === 204) return null;
    try {
      return (await res.json()) as T;
    } catch {
      throw new StorageError('GitHub yanıtı okunamadı.', 'INVALID_RESPONSE', res.status);
    }
  }

  #ref(): string {
    return `ref=${encodeURIComponent(this.#cfg.branch)}`;
  }

  async checkAccess(): Promise<{ canWrite: boolean; warning?: string }> {
    const res = await safeFetch(this.#fetch, `${API}/repos/${this.#cfg.repo}`, { headers: this.#headers(false) }, 'GitHub');
    if (res.status === 404) throw new StorageError('Repo bulunamadı veya token erişemiyor.', 'NOT_FOUND', 404);
    if (!res.ok) throw httpError(res.status, 'GitHub', res.headers);
    const d = (await res.json()) as { private?: boolean; permissions?: { push?: boolean } };
    if (d.private !== true) throw new StorageError('Güvenlik için repo PRIVATE olmalı.', 'FORBIDDEN');
    return { canWrite: d.permissions?.push === true };
  }

  async listEntries(): Promise<Map<UUID, string>> {
    const out = new Map<UUID, string>();
    let data: TreeResponse | null;
    try {
      data = await this.#request<TreeResponse>('GET', `git/trees/${encodeURIComponent(this.#cfg.branch)}?recursive=1`);
    } catch (e) {
      // Boş repo (409) veya branch yok (404) → henüz kayıt yok
      if (e instanceof StorageError && (e.code === 'NOT_FOUND' || e.code === 'CONFLICT')) return out;
      throw e;
    }
    if (!data || !Array.isArray(data.tree)) throw new StorageError('Beklenmeyen tree yanıtı.', 'INVALID_RESPONSE');
    if (data.truncated) throw new StorageError('Repo ağacı çok büyük (truncated).', 'INVALID_RESPONSE');
    for (const node of data.tree) {
      if (node.type !== 'blob' || !node.path.startsWith(`${VAULT_DIR}/`)) continue;
      const id = ENC_NAME_RE.exec(node.path)?.[1]?.toLowerCase();
      if (id && isUUID(id)) out.set(id, node.sha);
    }
    return out;
  }

  async #getText(path: string): Promise<RemoteFile<string> | null> {
    try {
      const data = await this.#request<ContentsFile>('GET', `contents/${path}?${this.#ref()}`);
      if (!data || data.type !== 'file' || data.encoding !== 'base64' || typeof data.content !== 'string') {
        throw new StorageError('Beklenmeyen dosya yanıtı.', 'INVALID_RESPONSE');
      }
      return { value: b64ToUtf8(data.content), sha: data.sha };
    } catch (e) {
      if (e instanceof StorageError && e.code === 'NOT_FOUND') return null;
      throw e;
    }
  }

  async #putText(path: string, text: string, sha: string | null, message: string): Promise<string> {
    const data = await this.#request<{ content: { sha: string } }>('PUT', `contents/${path}`, {
      message,
      content: utf8ToB64(text),
      branch: this.#cfg.branch,
      ...(sha ? { sha } : {}),
    });
    const newSha = data?.content?.sha;
    if (typeof newSha !== 'string') throw new StorageError('Yazma yanıtında sha yok.', 'INVALID_RESPONSE');
    return newSha;
  }

  async getEntry(id: UUID): Promise<RemoteFile<EncryptedFile> | null> {
    const f = await this.#getText(entryPath(id));
    return f ? { value: parseEntryJson(id, f.value), sha: f.sha } : null;
  }

  putEntry(id: UUID, file: EncryptedFile, sha: string | null): Promise<string> {
    // Commit mesajı kayıt hakkında bilgi sızdırmaz (yalnızca rastgele UUID)
    return this.#putText(entryPath(id), JSON.stringify(file), sha, `vault: ${sha ? 'update' : 'add'} ${id}`);
  }

  async deleteEntry(id: UUID, sha: string): Promise<void> {
    await this.#request('DELETE', `contents/${entryPath(id)}`, { message: `vault: delete ${id}`, sha, branch: this.#cfg.branch });
  }

  async getMeta(): Promise<RemoteFile<VaultMeta> | null> {
    const f = await this.#getText(META_PATH);
    return f ? { value: parseMetaJson(f.value), sha: f.sha } : null;
  }

  putMeta(meta: VaultMeta, sha: string | null): Promise<string> {
    return this.#putText(META_PATH, JSON.stringify(meta, null, 2), sha, 'vault: update meta');
  }
}
