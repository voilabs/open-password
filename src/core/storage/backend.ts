/**
 * Uzak depolama sözleşmesi. Kasa, her kayıt için ayrı bir şifreli dosya
 * (`vault/{uuid}.enc`) ve bir `vault/meta.json` tutar; bu arayüzü uygulayan
 * her arka uç (GitHub, GitLab, WebDAV…) SyncEngine ile çalışır.
 *
 * `version`: dosyanın uzak sürüm kimliği (GitHub blob SHA, WebDAV ETag…).
 * Yazma/silme bu sürümle yapılır; uzak dosya değiştiyse `CONFLICT` hatası verilir.
 */

import { isEncryptedFile } from '../crypto';
import type { EncryptedFile, UUID, VaultMeta } from '../types';

export type StorageErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'NETWORK'
  | 'INVALID_RESPONSE'
  | 'INVALID_CONFIG'
  | 'HTTP';

export class StorageError extends Error {
  constructor(
    message: string,
    public readonly code: StorageErrorCode,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'StorageError';
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface RemoteFile<T> {
  readonly value: T;
  /** Uzak sürüm kimliği (blob SHA / ETag) */
  readonly sha: string;
}

export interface RemoteBackend {
  /** Kullanıcıya gösterilecek kısa ad, ör. "GitHub · ali/kasa" */
  readonly label: string;
  /** Kimlik bilgilerini ve yazma iznini doğrular. */
  checkAccess(): Promise<{ canWrite: boolean; warning?: string }>;
  /** Tüm kayıtların id → sürüm haritası. */
  listEntries(): Promise<Map<UUID, string>>;
  getEntry(id: UUID): Promise<RemoteFile<EncryptedFile> | null>;
  /** sha null → yeni dosya. Yeni sürüm kimliğini döndürür. */
  putEntry(id: UUID, file: EncryptedFile, sha: string | null): Promise<string>;
  deleteEntry(id: UUID, sha: string): Promise<void>;
  getMeta(): Promise<RemoteFile<VaultMeta> | null>;
  putMeta(meta: VaultMeta, sha: string | null): Promise<string>;
}

// ---------------------------------------------------------------------------
// Ortak yardımcılar
// ---------------------------------------------------------------------------

export const VAULT_DIR = 'vault';
export const META_PATH = `${VAULT_DIR}/meta.json`;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const ENC_NAME_RE = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.enc$/i;

export function isUUID(s: string): s is UUID {
  return UUID_RE.test(s);
}

export function entryPath(id: UUID): string {
  if (!isUUID(id)) throw new StorageError('Geçersiz kayıt kimliği.', 'INVALID_CONFIG');
  return `${VAULT_DIR}/${id.toLowerCase()}.enc`;
}

export function parseEntryJson(id: UUID, text: string): EncryptedFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new StorageError(`${id}.enc geçerli JSON değil.`, 'INVALID_RESPONSE');
  }
  if (!isEncryptedFile(parsed)) throw new StorageError(`${id}.enc formatı geçersiz.`, 'INVALID_RESPONSE');
  return parsed;
}

export function parseMetaJson(text: string): VaultMeta {
  try {
    return JSON.parse(text) as VaultMeta;
  } catch {
    throw new StorageError('meta.json okunamadı.', 'INVALID_RESPONSE');
  }
}

/** HTTP durum kodunu ortak hata koduna çevirir. */
export function httpError(status: number, what: string, headers?: Headers): StorageError {
  if (status === 401) return new StorageError(`${what}: kimlik bilgileri geçersiz veya süresi dolmuş.`, 'UNAUTHORIZED', status);
  if (status === 429 || (status === 403 && headers?.get('x-ratelimit-remaining') === '0')) {
    return new StorageError(`${what}: istek sınırına ulaşıldı.`, 'RATE_LIMITED', status);
  }
  if (status === 403) return new StorageError(`${what}: bu işlem için yetki yok.`, 'FORBIDDEN', status);
  if (status === 404) return new StorageError(`${what}: bulunamadı.`, 'NOT_FOUND', status);
  if (status === 409 || status === 412 || status === 422) return new StorageError('Uzak dosya değişmiş (sürüm çakışması).', 'CONFLICT', status);
  return new StorageError(`${what}: HTTP ${status}`, 'HTTP', status);
}

/** fetch'i sarar: ağ hatasını StorageError('NETWORK')'e çevirir. */
export async function safeFetch(f: FetchLike, url: string, init: RequestInit, what: string): Promise<Response> {
  try {
    return await f(url, { cache: 'no-store', ...init });
  } catch {
    throw new StorageError(`${what}: sunucuya ulaşılamadı (çevrimdışı olabilirsiniz).`, 'NETWORK');
  }
}

export function defaultFetch(): FetchLike {
  return (i, init) => globalThis.fetch(i, init);
}
