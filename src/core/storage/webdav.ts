/**
 * WebDAV depolama arka ucu (Nextcloud, ownCloud, Synology, Box, kendi sunucunuz…).
 *
 * Sürüm kimliği: ETag. Yazma `If-Match` (veya yeni dosyada `If-None-Match: *`) ile
 * yapılır; sunucu 412 dönerse CONFLICT. XML, DOMParser olmadan ayrıştırılır
 * (service worker'da DOM yok).
 */

import { bytesToBase64 } from '../crypto';
import type { EncryptedFile, UUID, VaultMeta, WebDavConfig } from '../types';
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

export function validateWebDavConfig(cfg: WebDavConfig): void {
  let u: URL;
  try {
    u = new URL(cfg.url);
  } catch {
    throw new StorageError('WebDAV adresi geçersiz.', 'INVALID_CONFIG');
  }
  if (u.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1)$/.test(u.hostname)) {
    throw new StorageError('WebDAV adresi https:// olmalı (şifreler düz HTTP ile gönderilmez).', 'INVALID_CONFIG');
  }
  if (!cfg.username) throw new StorageError('WebDAV kullanıcı adı gerekli.', 'INVALID_CONFIG');
}

const unescapeXml = (s: string): string =>
  s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** PROPFIND multistatus → [{ href, etag }] (ad alanı öneki ne olursa olsun). */
export function parseMultistatus(xml: string): Array<{ href: string; etag: string | null }> {
  const out: Array<{ href: string; etag: string | null }> = [];
  const resp = /<(?:[\w-]+:)?response\b[\s\S]*?<\/(?:[\w-]+:)?response>/gi;
  for (const m of xml.matchAll(resp)) {
    const block = m[0];
    const href = /<(?:[\w-]+:)?href>\s*([^<]+?)\s*<\//i.exec(block)?.[1];
    const etag = /<(?:[\w-]+:)?getetag>\s*([^<]+?)\s*<\//i.exec(block)?.[1];
    if (href) out.push({ href: decodeURIComponent(unescapeXml(href)), etag: etag ? unescapeXml(etag) : null });
  }
  return out;
}

const PROPFIND_BODY = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:getetag/></d:prop></d:propfind>';

export class WebDavBackend implements RemoteBackend {
  readonly #fetch: FetchLike;
  readonly #base: string;
  readonly #auth: string;

  constructor(cfg: WebDavConfig, fetchImpl?: FetchLike) {
    validateWebDavConfig(cfg);
    this.#fetch = fetchImpl ?? defaultFetch();
    this.#base = cfg.url.endsWith('/') ? cfg.url : `${cfg.url}/`;
    this.#auth = `Basic ${bytesToBase64(new TextEncoder().encode(`${cfg.username}:${cfg.password}`))}`;
  }

  get label(): string {
    const u = new URL(this.#base);
    return `WebDAV · ${u.hostname}${u.pathname.length > 30 ? '/…' + u.pathname.slice(-24) : u.pathname}`;
  }

  #url(path: string): string {
    return new URL(path, this.#base).toString();
  }

  #req(method: string, path: string, headers: Record<string, string> = {}, body?: string): Promise<Response> {
    return safeFetch(this.#fetch, this.#url(path), { method, headers: { Authorization: this.#auth, ...headers }, ...(body !== undefined ? { body } : {}) }, 'WebDAV');
  }

  async #ensureDir(path: string): Promise<void> {
    const res = await this.#req('MKCOL', path);
    // 201 oluşturuldu, 405 zaten var
    if (!res.ok && res.status !== 405) throw httpError(res.status, 'WebDAV');
  }

  async checkAccess(): Promise<{ canWrite: boolean; warning?: string }> {
    const res = await this.#req('PROPFIND', '', { Depth: '0', 'Content-Type': 'application/xml' }, PROPFIND_BODY);
    if (res.status === 404) await this.#ensureDir('');
    else if (!res.ok && res.status !== 207) throw httpError(res.status, 'WebDAV');
    await this.#ensureDir(`${VAULT_DIR}/`);
    // Yazma testi: geçici dosya yaz-sil
    const probe = `${VAULT_DIR}/.op-write-test`;
    const put = await this.#req('PUT', probe, { 'Content-Type': 'text/plain' }, 'ok');
    if (!put.ok) return { canWrite: false };
    await this.#req('DELETE', probe);
    return { canWrite: true };
  }

  async listEntries(): Promise<Map<UUID, string>> {
    const out = new Map<UUID, string>();
    const res = await this.#req('PROPFIND', `${VAULT_DIR}/`, { Depth: '1', 'Content-Type': 'application/xml' }, PROPFIND_BODY);
    if (res.status === 404) return out;
    if (res.status !== 207 && !res.ok) throw httpError(res.status, 'WebDAV');
    for (const { href, etag } of parseMultistatus(await res.text())) {
      const id = ENC_NAME_RE.exec(href)?.[1]?.toLowerCase();
      if (id && isUUID(id) && etag) out.set(id, etag);
    }
    return out;
  }

  async #getText(path: string): Promise<RemoteFile<string> | null> {
    const res = await this.#req('GET', path);
    if (res.status === 404) return null;
    if (!res.ok) throw httpError(res.status, 'WebDAV');
    const etag = res.headers.get('etag') ?? (await this.#etag(path));
    if (!etag) throw new StorageError('WebDAV sunucusu ETag döndürmüyor (sürüm takibi gerekli).', 'INVALID_RESPONSE');
    return { value: await res.text(), sha: etag };
  }

  async #etag(path: string): Promise<string | null> {
    const res = await this.#req('PROPFIND', path, { Depth: '0', 'Content-Type': 'application/xml' }, PROPFIND_BODY);
    if (!res.ok && res.status !== 207) return null;
    return parseMultistatus(await res.text())[0]?.etag ?? null;
  }

  async #putText(path: string, text: string, sha: string | null): Promise<string> {
    const cond: Record<string, string> = sha ? { 'If-Match': sha } : { 'If-None-Match': '*' };
    let res = await this.#req('PUT', path, { 'Content-Type': 'application/json', ...cond }, text);
    if (res.status === 409) {
      // Üst klasör yok
      await this.#ensureDir(`${VAULT_DIR}/`);
      res = await this.#req('PUT', path, { 'Content-Type': 'application/json', ...cond }, text);
    }
    if (!res.ok) throw httpError(res.status === 412 ? 412 : res.status, 'WebDAV');
    const etag = res.headers.get('etag') ?? (await this.#etag(path));
    if (!etag) throw new StorageError('WebDAV sunucusu ETag döndürmüyor.', 'INVALID_RESPONSE');
    return etag;
  }

  async getEntry(id: UUID): Promise<RemoteFile<EncryptedFile> | null> {
    const f = await this.#getText(entryPath(id));
    return f ? { value: parseEntryJson(id, f.value), sha: f.sha } : null;
  }

  putEntry(id: UUID, file: EncryptedFile, sha: string | null): Promise<string> {
    return this.#putText(entryPath(id), JSON.stringify(file), sha);
  }

  async deleteEntry(id: UUID, sha: string): Promise<void> {
    const res = await this.#req('DELETE', entryPath(id), { 'If-Match': sha });
    if (res.status === 404) return;
    if (!res.ok) throw httpError(res.status, 'WebDAV');
  }

  async getMeta(): Promise<RemoteFile<VaultMeta> | null> {
    const f = await this.#getText(META_PATH);
    return f ? { value: parseMetaJson(f.value), sha: f.sha } : null;
  }

  putMeta(meta: VaultMeta, sha: string | null): Promise<string> {
    return this.#putText(META_PATH, JSON.stringify(meta, null, 2), sha);
  }
}
