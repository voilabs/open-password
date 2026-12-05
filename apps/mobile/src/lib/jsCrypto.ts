/**
 * Expo Go yedeği: @core'un kullandığı Web Crypto alt kümesinin saf JS uygulaması
 * (PBKDF2-SHA256 → AES-256-GCM anahtarı, AES-GCM encrypt/decrypt, raw import/export).
 * Çıktı native Web Crypto ile bayt bayt aynıdır; kasa formatı değişmez.
 * Yalnızca native modül yokken (Expo Go) devreye girer. PBKDF2 için optimize edilmiş fastPbkdf2 kullanılır.
 */
import { pbkdf2Sha256 } from './fastPbkdf2';
import { gcm } from '@noble/ciphers/aes.js';
import * as ExpoCrypto from 'expo-crypto';

type Algo = string | { name: string; [k: string]: unknown };
const algName = (a: Algo) => (typeof a === 'string' ? a : a.name).toUpperCase();

/** Ham anahtar baytlarını taşıyan sahte CryptoKey. */
class JsKey {
  readonly type = 'secret';
  constructor(
    readonly raw: Uint8Array,
    readonly algorithm: { name: string; length?: number },
    readonly extractable: boolean,
    readonly usages: string[],
  ) {}
}

const toBytes = (d: BufferSource): Uint8Array =>
  d instanceof Uint8Array ? new Uint8Array(d) : ArrayBuffer.isView(d) ? new Uint8Array(d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength)) : new Uint8Array(d as ArrayBuffer);
const toBuf = (u: Uint8Array): ArrayBuffer => u.slice().buffer as ArrayBuffer;
const asKey = (k: unknown): JsKey => {
  if (!(k instanceof JsKey)) throw new DOMException('Geçersiz anahtar', 'InvalidAccessError');
  return k;
};

const subtle = {
  async importKey(format: string, data: BufferSource, algorithm: Algo, extractable: boolean, usages: string[]) {
    if (format !== 'raw') throw new DOMException('Yalnızca raw desteklenir', 'NotSupportedError');
    const name = algName(algorithm);
    if (name !== 'PBKDF2' && name !== 'AES-GCM') throw new DOMException(name, 'NotSupportedError');
    const raw = toBytes(data); // kopya: çağıran orijinali sıfırlayabilir
    return new JsKey(raw, { name, length: name === 'AES-GCM' ? raw.length * 8 : undefined }, extractable, usages);
  },

  async deriveKey(
    params: { name: string; hash: string; salt: BufferSource; iterations: number },
    base: unknown,
    derived: { name: string; length: number },
    extractable: boolean,
    usages: string[],
  ) {
    if (algName(params.name) !== 'PBKDF2' || params.hash.toUpperCase() !== 'SHA-256') {
      throw new DOMException('Desteklenmeyen KDF', 'NotSupportedError');
    }
    const out = await pbkdf2Sha256(asKey(base).raw, toBytes(params.salt), params.iterations, derived.length / 8);
    return new JsKey(out, { name: 'AES-GCM', length: derived.length }, extractable, usages);
  },

  async exportKey(format: string, key: unknown) {
    const k = asKey(key);
    // Bu JS yedeğinde anahtar baytları zaten JS belleğinde; "extractable: false" gerçek bir koruma sağlamaz.
    // Biyometri, kasa anahtarını sarmak için onu dışa aktarmak zorunda (biyometriyle açılan kasa dahil).
    if (format !== 'raw') throw new DOMException('Desteklenmeyen biçim', 'NotSupportedError');
    return toBuf(k.raw);
  },

  async encrypt(p: { name: string; iv: BufferSource; additionalData?: BufferSource }, key: unknown, data: BufferSource) {
    const aad = p.additionalData ? toBytes(p.additionalData) : undefined;
    return toBuf(gcm(asKey(key).raw, toBytes(p.iv), aad).encrypt(toBytes(data)));
  },

  async decrypt(p: { name: string; iv: BufferSource; additionalData?: BufferSource }, key: unknown, data: BufferSource) {
    const aad = p.additionalData ? toBytes(p.additionalData) : undefined;
    try {
      return toBuf(gcm(asKey(key).raw, toBytes(p.iv), aad).decrypt(toBytes(data)));
    } catch {
      throw new DOMException('Şifre çözülemedi', 'OperationError');
    }
  },
};

export function installJsCrypto(): void {
  const g = globalThis as unknown as { crypto?: Record<string, unknown> };
  g.crypto = {
    ...(g.crypto ?? {}),
    getRandomValues: <T extends ArrayBufferView>(a: T) => ExpoCrypto.getRandomValues(a as never) as T,
    randomUUID: () => ExpoCrypto.randomUUID(),
    subtle,
  };
}
