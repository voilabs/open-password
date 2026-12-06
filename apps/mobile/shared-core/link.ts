/**
 * Cihaz bağlama kodu: bir cihazdaki depolama ayarlarını (repo, token, sunucu…) başka bir cihaza taşır.
 *
 * Kod ana parolayla şifrelenir (PBKDF2-SHA256 600k + AES-256-GCM, rastgele salt). Yeni cihaz kasayı
 * açmak için ana parolayı zaten bilmek zorunda; kodu ele geçiren biri parola olmadan hiçbir şey okuyamaz.
 * Böylece her cihaz için yeni bir GitHub/GitLab token'ı üretmek gerekmez.
 *
 * Biçim: "opw-link:1." + base64url(salt[16] | iv[12] | şifreli JSON)
 */

import { CryptoError, decryptBytes, deriveKey, encryptBytes, generateSalt, SALT_LENGTH, IV_LENGTH, type Bytes } from './crypto';
import { fromB64url, toB64url } from './passkey';
import type { StorageConfig } from './types';
import { WrongPasswordError } from './vault';

export const LINK_PREFIX = 'opw-link:1.';
const AAD = new TextEncoder().encode('opw-link:1');

export interface LinkPayload {
  /** Kasanın adı (yeni cihazda aynı adla görünsün). */
  readonly name?: string;
  readonly storage: Exclude<StorageConfig, { kind: 'local' }>;
}

export class InvalidLinkCodeError extends Error {
  constructor() {
    super('Invalid link code.');
    this.name = 'InvalidLinkCodeError';
  }
}

/** Metnin içinde bir bağlantı kodu var mı (QR'dan veya yapıştırılan metinden). */
export function findLinkCode(text: string): string | null {
  const m = /opw-link:1\.[A-Za-z0-9_-]+/.exec(text);
  return m ? m[0] : null;
}

export async function createLinkCode(masterPassword: string, payload: LinkPayload): Promise<string> {
  if ((payload.storage.kind as string) === 'local') throw new Error('A local vault cannot be linked.');
  const salt = generateSalt();
  const key = await deriveKey(masterPassword, salt);
  const plain = new TextEncoder().encode(JSON.stringify({ v: 1, name: payload.name, storage: payload.storage }));
  const { iv, ciphertext } = await encryptBytes(key, plain, AAD);
  plain.fill(0);
  const out = new Uint8Array(salt.length + iv.length + ciphertext.length);
  out.set(salt, 0);
  out.set(iv, salt.length);
  out.set(ciphertext, salt.length + iv.length);
  return LINK_PREFIX + toB64url(out);
}

export async function readLinkCode(code: string, masterPassword: string): Promise<LinkPayload> {
  const found = findLinkCode(code.trim());
  if (!found) throw new InvalidLinkCodeError();
  let raw: Bytes;
  try {
    raw = fromB64url(found.slice(LINK_PREFIX.length));
  } catch {
    throw new InvalidLinkCodeError();
  }
  if (raw.length < SALT_LENGTH + IV_LENGTH + 17) throw new InvalidLinkCodeError();
  const salt = raw.slice(0, SALT_LENGTH);
  const iv = raw.slice(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
  const ct = raw.slice(SALT_LENGTH + IV_LENGTH);
  const key = await deriveKey(masterPassword, salt);
  let plain: Bytes;
  try {
    plain = await decryptBytes(key, iv, ct, AAD);
  } catch (e) {
    if (e instanceof CryptoError && e.code === 'DECRYPT_FAILED') throw new WrongPasswordError();
    throw e;
  }
  let obj: unknown;
  try {
    obj = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new InvalidLinkCodeError();
  } finally {
    plain.fill(0);
  }
  const o = obj as { v?: unknown; name?: unknown; storage?: { kind?: unknown } } | null;
  const kind = o?.storage?.kind;
  if (o?.v !== 1 || typeof kind !== 'string' || !['github', 'gitlab', 'webdav', 'desktop'].includes(kind)) {
    throw new InvalidLinkCodeError();
  }
  const storage = o.storage as LinkPayload['storage'];
  return typeof o.name === 'string' ? { name: o.name, storage } : { storage };
}
