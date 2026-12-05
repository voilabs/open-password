/**
 * Kriptografi modülü — yalnızca Web Crypto API (globalThis.crypto.subtle).
 *
 *  - KDF:        PBKDF2-HMAC-SHA256, >= 600.000 iterasyon, 16 byte salt → 256-bit anahtar
 *  - Şifreleme:  AES-256-GCM, 12 byte rastgele IV, 128-bit auth tag
 *
 * Bu dosya chrome.*, window veya localStorage KULLANMAZ; Web Crypto'yu
 * globalThis üzerinden alır (tarayıcı, Service Worker, Node >= 19, React Native
 * polyfill'leri ile uyumlu).
 *
 * Türetilen anahtarlar `extractable: false` olarak oluşturulur: ham anahtar
 * byte'ları JS tarafından asla okunamaz.
 */

import {
  ENCRYPTED_FILE_VERSION,
  type Base64,
  type EncryptedFile,
  type KdfParams,
} from './types';

// ---------------------------------------------------------------------------
// Tipler & sabitler
// ---------------------------------------------------------------------------

/** ArrayBuffer destekli byte dizisi (Web Crypto BufferSource ile uyumlu). */
export type Bytes = Uint8Array<ArrayBuffer>;

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------

export const PBKDF2_MIN_ITERATIONS = 600_000;
export const PBKDF2_DEFAULT_ITERATIONS = 600_000;
export const SALT_LENGTH = 16;
export const IV_LENGTH = 12;
export const KEY_LENGTH_BITS = 256;
export const GCM_TAG_LENGTH_BITS = 128;

const VERIFIER_PLAINTEXT = 'open-password:verifier:v1';

// ---------------------------------------------------------------------------
// Hatalar
// ---------------------------------------------------------------------------

export class CryptoError extends Error {
  constructor(
    message: string,
    public readonly code: 'UNSUPPORTED' | 'INVALID_INPUT' | 'DECRYPT_FAILED' | 'WEAK_PARAMS',
  ) {
    super(message);
    this.name = 'CryptoError';
  }
}

// ---------------------------------------------------------------------------
// Ortam
// ---------------------------------------------------------------------------

function getCrypto(): Crypto {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  if (!c?.subtle || typeof c.getRandomValues !== 'function') {
    throw new CryptoError('Web Crypto API bu ortamda mevcut değil.', 'UNSUPPORTED');
  }
  return c;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

// ---------------------------------------------------------------------------
// Base64 (btoa/atob'a bağımlı değil — her JS runtime'da çalışır)
// ---------------------------------------------------------------------------

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_LOOKUP: Int16Array = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64.length; i++) t[B64.charCodeAt(i)] = i;
  return t;
})();

export function bytesToBase64(bytes: Bytes): Base64 {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + B64[n & 63]!;
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i]! << 16;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + '==';
  } else if (rem === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + '=';
  }
  return out as Base64;
}

export function base64ToBytes(input: string): Bytes {
  const s = input.replace(/\s+/g, '');
  if (s.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(s)) {
    throw new CryptoError('Geçersiz base64 girdisi.', 'INVALID_INPUT');
  }
  const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((s.length / 4) * 3 - pad);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const a = B64_LOOKUP[s.charCodeAt(i)]!;
    const b = B64_LOOKUP[s.charCodeAt(i + 1)]!;
    const c = s[i + 2] === '=' ? 0 : B64_LOOKUP[s.charCodeAt(i + 2)]!;
    const d = s[i + 3] === '=' ? 0 : B64_LOOKUP[s.charCodeAt(i + 3)]!;
    const n = (a << 18) | (b << 12) | (c << 6) | d;
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Rastgelelik
// ---------------------------------------------------------------------------

export function randomBytes(length: number): Bytes {
  if (!Number.isInteger(length) || length <= 0 || length > 65536) {
    throw new CryptoError('Geçersiz rastgele byte uzunluğu.', 'INVALID_INPUT');
  }
  return getCrypto().getRandomValues(new Uint8Array(length));
}

export function generateSalt(): Bytes {
  return randomBytes(SALT_LENGTH);
}

export function generateIv(): Bytes {
  return randomBytes(IV_LENGTH);
}

/** Tarafsız (modulo bias'sız) [0, max) aralığında rastgele tamsayı. */
export function randomInt(max: number): number {
  if (!Number.isInteger(max) || max <= 0 || max > 2 ** 32) {
    throw new CryptoError('Geçersiz aralık.', 'INVALID_INPUT');
  }
  const limit = 2 ** 32 - (2 ** 32 % max);
  const buf = new Uint32Array(1);
  for (;;) {
    getCrypto().getRandomValues(buf);
    const v = buf[0]!;
    if (v < limit) return v % max;
  }
}

/** RFC 4122 v4 UUID. */
export function randomUUID(): string {
  const c = getCrypto();
  if (typeof c.randomUUID === 'function') return c.randomUUID();
  const b = randomBytes(16);
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---------------------------------------------------------------------------
// Anahtar türetme (PBKDF2)
// ---------------------------------------------------------------------------

export async function deriveKey(
  masterPassword: string,
  salt: Bytes,
  iterations: number = PBKDF2_DEFAULT_ITERATIONS,
  extractable = false,
): Promise<CryptoKey> {
  if (masterPassword.length === 0) {
    throw new CryptoError('Master password boş olamaz.', 'INVALID_INPUT');
  }
  if (salt.length < SALT_LENGTH) {
    throw new CryptoError(`Salt en az ${SALT_LENGTH} byte olmalı.`, 'WEAK_PARAMS');
  }
  if (!Number.isInteger(iterations) || iterations < PBKDF2_MIN_ITERATIONS) {
    throw new CryptoError(`İterasyon sayısı en az ${PBKDF2_MIN_ITERATIONS} olmalı.`, 'WEAK_PARAMS');
  }

  const subtle = getCrypto().subtle;
  const pwBytes = textEncoder.encode(masterPassword.normalize('NFKC'));
  try {
    const baseKey = await subtle.importKey('raw', pwBytes, 'PBKDF2', false, ['deriveKey']);
    return await subtle.deriveKey(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      baseKey,
      { name: 'AES-GCM', length: KEY_LENGTH_BITS },
      extractable, // varsayılan false; yalnızca oturum kalıcılığı için true
      ['encrypt', 'decrypt'],
    );
  } finally {
    pwBytes.fill(0); // ham şifre byte'larını bellekten temizle
  }
}

export function createKdfParams(iterations: number = PBKDF2_DEFAULT_ITERATIONS): KdfParams {
  return {
    algorithm: 'PBKDF2',
    hash: 'SHA-256',
    iterations,
    salt: bytesToBase64(generateSalt()),
  };
}

export function deriveKeyFromParams(
  masterPassword: string,
  params: KdfParams,
  extractable = false,
): Promise<CryptoKey> {
  return deriveKey(masterPassword, base64ToBytes(params.salt), params.iterations, extractable);
}

/**
 * Ham anahtarı dışa aktarır. YALNIZCA kalıcı olmayan oturum belleğine
 * (ör. chrome.storage.session) yazmak için kullanılmalıdır — asla diske değil.
 */
export async function exportRawKey(key: CryptoKey): Promise<Base64> {
  const raw = new Uint8Array(await getCrypto().subtle.exportKey('raw', key));
  try {
    return bytesToBase64(raw);
  } finally {
    raw.fill(0);
  }
}

/** Ham anahtarı içe aktarır; sonuç her zaman dışa aktarılamaz (non-extractable). */
export async function importRawKey(raw: Base64): Promise<CryptoKey> {
  const bytes = base64ToBytes(raw);
  if (bytes.length !== KEY_LENGTH_BITS / 8) {
    throw new CryptoError('Geçersiz anahtar uzunluğu.', 'INVALID_INPUT');
  }
  try {
    return await getCrypto().subtle.importKey('raw', bytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  } finally {
    bytes.fill(0);
  }
}

// ---------------------------------------------------------------------------
// AES-256-GCM
// ---------------------------------------------------------------------------

export async function encryptBytes(
  key: CryptoKey,
  plaintext: Bytes,
  additionalData?: Bytes,
): Promise<{ iv: Bytes; ciphertext: Bytes }> {
  const iv = generateIv();
  const params: AesGcmParams = { name: 'AES-GCM', iv, tagLength: GCM_TAG_LENGTH_BITS };
  if (additionalData) params.additionalData = additionalData;
  const ct = await getCrypto().subtle.encrypt(params, key, plaintext);
  return { iv, ciphertext: new Uint8Array(ct) };
}

export async function decryptBytes(
  key: CryptoKey,
  iv: Bytes,
  ciphertext: Bytes,
  additionalData?: Bytes,
): Promise<Bytes> {
  if (iv.length !== IV_LENGTH) {
    throw new CryptoError(`IV ${IV_LENGTH} byte olmalı.`, 'INVALID_INPUT');
  }
  const params: AesGcmParams = { name: 'AES-GCM', iv, tagLength: GCM_TAG_LENGTH_BITS };
  if (additionalData) params.additionalData = additionalData;
  try {
    return new Uint8Array(await getCrypto().subtle.decrypt(params, key, ciphertext));
  } catch {
    // GCM auth tag doğrulaması başarısız: yanlış anahtar veya kurcalanmış veri.
    throw new CryptoError('Şifre çözme başarısız (yanlış şifre veya bozuk veri).', 'DECRYPT_FAILED');
  }
}

// ---------------------------------------------------------------------------
// EncryptedFile ({ v, salt, iv, data }) yardımcıları
// ---------------------------------------------------------------------------

/** AAD: sürüm + salt'ı şifreli veriye bağlar (alanların değiştirilmesini engeller). */
function buildAad(v: number, salt: string): Bytes {
  return textEncoder.encode(`op:v${v}:${salt}`);
}

/**
 * JSON-serileştirilebilir bir değeri şifreler.
 * @param salt Anahtarın türetildiği salt (base64). Dosya kendi kendini tanımlasın
 *             ve farklı salt ile türetilmiş anahtarlar da çözülebilsin diye saklanır.
 */
export async function encryptJson<T>(key: CryptoKey, salt: Base64, value: T): Promise<EncryptedFile> {
  const plain = textEncoder.encode(JSON.stringify(value));
  try {
    const { iv, ciphertext } = await encryptBytes(key, plain, buildAad(ENCRYPTED_FILE_VERSION, salt));
    return {
      v: ENCRYPTED_FILE_VERSION,
      salt,
      iv: bytesToBase64(iv),
      data: bytesToBase64(ciphertext),
    };
  } finally {
    plain.fill(0);
  }
}

export async function decryptJson<T>(key: CryptoKey, file: EncryptedFile): Promise<T> {
  assertEncryptedFile(file);
  const plain = await decryptBytes(
    key,
    base64ToBytes(file.iv),
    base64ToBytes(file.data),
    buildAad(file.v, file.salt),
  );
  try {
    return JSON.parse(textDecoder.decode(plain)) as T;
  } finally {
    plain.fill(0);
  }
}

export function isEncryptedFile(x: unknown): x is EncryptedFile {
  if (typeof x !== 'object' || x === null) return false;
  const o = x as Record<string, unknown>;
  return (
    o['v'] === ENCRYPTED_FILE_VERSION &&
    typeof o['salt'] === 'string' &&
    typeof o['iv'] === 'string' &&
    typeof o['data'] === 'string'
  );
}

export function assertEncryptedFile(x: unknown): asserts x is EncryptedFile {
  if (!isEncryptedFile(x)) {
    throw new CryptoError('Geçersiz veya desteklenmeyen şifreli dosya formatı.', 'INVALID_INPUT');
  }
}

export function parseEncryptedFile(json: string): EncryptedFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new CryptoError('Şifreli dosya JSON olarak okunamadı.', 'INVALID_INPUT');
  }
  assertEncryptedFile(parsed);
  return parsed;
}

// ---------------------------------------------------------------------------
// Master password doğrulayıcı
// ---------------------------------------------------------------------------

export function createVerifier(key: CryptoKey, salt: Base64): Promise<EncryptedFile> {
  return encryptJson(key, salt, VERIFIER_PLAINTEXT);
}

/** Anahtar doğruysa true; yanlış şifrede false döner (hata fırlatmaz). */
export async function checkVerifier(key: CryptoKey, verifier: EncryptedFile): Promise<boolean> {
  try {
    return (await decryptJson<string>(key, verifier)) === VERIFIER_PLAINTEXT;
  } catch (e) {
    if (e instanceof CryptoError && e.code === 'DECRYPT_FAILED') return false;
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Anahtar önbelleği (yalnızca RAM). Her .enc dosyasında salt bulunduğundan,
// aynı salt için 600k iterasyonu tekrar tekrar çalıştırmamak adına kullanılır.
// ---------------------------------------------------------------------------

export class KeyRing {
  readonly #keys = new Map<string, Promise<CryptoKey>>();
  #password: string | null;
  readonly #iterations: number;

  constructor(masterPassword: string, iterations: number = PBKDF2_DEFAULT_ITERATIONS) {
    this.#password = masterPassword;
    this.#iterations = iterations;
  }

  /** Bilinen bir salt+anahtar çiftini ekler (ör. kilit açılışında türetilen). */
  add(salt: Base64, key: CryptoKey): void {
    this.#keys.set(salt, Promise.resolve(key));
  }

  getKey(salt: Base64): Promise<CryptoKey> {
    const cached = this.#keys.get(salt);
    if (cached) return cached;
    if (this.#password === null) throw new CryptoError('KeyRing kilitli.', 'INVALID_INPUT');
    const p = deriveKey(this.#password, base64ToBytes(salt), this.#iterations);
    p.catch(() => this.#keys.delete(salt));
    this.#keys.set(salt, p);
    return p;
  }

  async decrypt<T>(file: EncryptedFile): Promise<T> {
    return decryptJson<T>(await this.getKey(file.salt), file);
  }

  /**
   * Master password referansını bırakır. (JS string'leri değiştirilemez;
   * referansı kaldırıp GC'ye bırakmak yapılabilecek en iyi şeydir.)
   */
  forgetPassword(): void {
    this.#password = null;
  }

  clear(): void {
    this.#keys.clear();
    this.#password = null;
  }
}
