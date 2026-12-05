/**
 * Masaüstü uygulaması yerel sunucu arka ucu.
 *
 * Sunucu yalnızca şifreli `vault/meta.json` ve `vault/{uuid}.enc` dosyalarını
 * saklar; kasa şifresi asla masaüstü sunucusuna gönderilmez.
 *
 * Masaüstü uygulaması kapalıyken `StorageError('NETWORK')` döner; eklenti
 * yerel şifreli önbellekle çalışmaya devam eder ve sunucu açıldığında eşler.
 */

import type { DesktopConfig, EncryptedFile, UUID, VaultMeta } from '../types';
import {
  StorageError,
  defaultFetch,
  httpError,
  isUUID,
  parseEntryJson,
  parseMetaJson,
  safeFetch,
  type FetchLike,
  type RemoteBackend,
  type RemoteFile,
} from './backend';

export const DEFAULT_DESKTOP_URL = 'http://127.0.0.1:43110';

export class DesktopBackend implements RemoteBackend {
  readonly label: string;
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly fetch: FetchLike;

  constructor(cfg: DesktopConfig, fetchImpl: FetchLike = defaultFetch()) {
    const raw = (cfg.url || DEFAULT_DESKTOP_URL).trim().replace(/\/+$/, '');
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      throw new StorageError('Masaüstü sunucu adresi geçersiz.', 'INVALID_CONFIG');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new StorageError('Masaüstü sunucu adresi http:// veya https:// olmalı.', 'INVALID_CONFIG');
    }
    if (parsed.hostname !== '127.0.0.1' && parsed.hostname !== 'localhost' && parsed.hostname !== '::1') {
      throw new StorageError('Masaüstü sunucusu yalnızca localhost / 127.0.0.1 olabilir.', 'INVALID_CONFIG');
    }
    this.baseUrl = `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
    this.token = cfg.token.trim();
    this.fetch = fetchImpl;
    this.label = `Masaüstü · ${parsed.host}`;
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    const h: Record<string, string> = { ...extra };
    if (this.token) h['Authorization'] = `Bearer ${this.token}`;
    return h;
  }

  async checkAccess(): Promise<{ canWrite: boolean; warning?: string }> {
    const res = await safeFetch(this.fetch, `${this.baseUrl}/vault/entries`, { headers: this.headers() }, 'Masaüstü sunucusu');
    if (!res.ok) throw httpError(res.status, 'Masaüstü sunucusu', res.headers);
    return { canWrite: true };
  }

  async listEntries(): Promise<Map<UUID, string>> {
    const res = await safeFetch(this.fetch, `${this.baseUrl}/vault/entries`, { headers: this.headers() }, 'Kayıt listesi');
    if (!res.ok) throw httpError(res.status, 'Kayıt listesi', res.headers);
    const data = (await res.json()) as { entries?: Record<string, string> };
    const map = new Map<UUID, string>();
    for (const [id, sha] of Object.entries(data.entries ?? {})) {
      if (isUUID(id) && typeof sha === 'string') map.set(id.toLowerCase() as UUID, sha);
    }
    return map;
  }

  async getEntry(id: UUID): Promise<RemoteFile<EncryptedFile> | null> {
    if (!isUUID(id)) throw new StorageError('Geçersiz kayıt kimliği.', 'INVALID_CONFIG');
    const res = await safeFetch(
      this.fetch,
      `${this.baseUrl}/vault/entries/${id.toLowerCase()}`,
      { headers: this.headers() },
      'Kayıt okuma',
    );
    if (res.status === 404) return null;
    if (!res.ok) throw httpError(res.status, 'Kayıt okuma', res.headers);
    const sha = res.headers.get('etag')?.replace(/^"|"$/g, '') ?? '';
    const text = await res.text();
    const file = parseEntryJson(id, text);
    return { value: file, sha };
  }

  async putEntry(id: UUID, file: EncryptedFile, sha: string | null): Promise<string> {
    if (!isUUID(id)) throw new StorageError('Geçersiz kayıt kimliği.', 'INVALID_CONFIG');
    const hdrs: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(sha === null ? { 'If-None-Match': '*' } : { 'If-Match': sha }),
    };
    const res = await safeFetch(
      this.fetch,
      `${this.baseUrl}/vault/entries/${id.toLowerCase()}`,
      { method: 'PUT', headers: this.headers(hdrs), body: JSON.stringify(file) },
      'Kayıt yazma',
    );
    if (!res.ok) throw httpError(res.status, 'Kayıt yazma', res.headers);
    const body = (await res.json()) as { sha?: string };
    return body.sha ?? res.headers.get('etag')?.replace(/^"|"$/g, '') ?? '';
  }

  async deleteEntry(id: UUID, sha: string): Promise<void> {
    if (!isUUID(id)) throw new StorageError('Geçersiz kayıt kimliği.', 'INVALID_CONFIG');
    const res = await safeFetch(
      this.fetch,
      `${this.baseUrl}/vault/entries/${id.toLowerCase()}`,
      { method: 'DELETE', headers: this.headers({ 'If-Match': sha }) },
      'Kayıt silme',
    );
    if (res.status === 404) return;
    if (!res.ok) throw httpError(res.status, 'Kayıt silme', res.headers);
  }

  async getMeta(): Promise<RemoteFile<VaultMeta> | null> {
    const res = await safeFetch(this.fetch, `${this.baseUrl}/vault/meta`, { headers: this.headers() }, 'Kasa meta');
    if (res.status === 404) return null;
    if (!res.ok) throw httpError(res.status, 'Kasa meta', res.headers);
    const sha = res.headers.get('etag')?.replace(/^"|"$/g, '') ?? '';
    const text = await res.text();
    return { value: parseMetaJson(text), sha };
  }

  async putMeta(meta: VaultMeta, sha: string | null): Promise<string> {
    const hdrs: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(sha === null ? { 'If-None-Match': '*' } : { 'If-Match': sha }),
    };
    const res = await safeFetch(
      this.fetch,
      `${this.baseUrl}/vault/meta`,
      { method: 'PUT', headers: this.headers(hdrs), body: JSON.stringify(meta) },
      'Kasa meta yazma',
    );
    if (!res.ok) throw httpError(res.status, 'Kasa meta yazma', res.headers);
    const body = (await res.json()) as { sha?: string };
    return body.sha ?? res.headers.get('etag')?.replace(/^"|"$/g, '') ?? '';
  }
}
