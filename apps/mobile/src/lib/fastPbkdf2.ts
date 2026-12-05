/**
 * Hızlı PBKDF2-HMAC-SHA256 (saf JS, Hermes için).
 *
 * Genel amaçlı kütüphane her iterasyonda HMAC nesnesi klonlar, bayt dizileri ayırır.
 * Burada HMAC'in iç/dış pad durumu bir kez hesaplanır; her iterasyon tam olarak
 * 2 sıkıştırma (compress) çağrısıdır ve hiç bellek ayrılmaz (32-bit kelimelerle çalışır).
 * Sonuç RFC 8018 / Web Crypto ile bayt bayt aynıdır.
 */
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';

const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
const W = new Int32Array(64);

/** st (8 kelime) durumundan başlayıp blok (16 kelime) sıkıştırır, sonucu out'a (8 kelime) yazar. */
function compress(st: Int32Array, blk: Int32Array, out: Int32Array): void {
  for (let i = 0; i < 16; i++) W[i] = blk[i];
  for (let i = 16; i < 64; i++) {
    const w15 = W[i - 15], w2 = W[i - 2];
    const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
    const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
  }
  let a = st[0], b = st[1], c = st[2], d = st[3], e = st[4], f = st[5], g = st[6], h = st[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  out[0] = (st[0] + a) | 0; out[1] = (st[1] + b) | 0; out[2] = (st[2] + c) | 0; out[3] = (st[3] + d) | 0;
  out[4] = (st[4] + e) | 0; out[5] = (st[5] + f) | 0; out[6] = (st[6] + g) | 0; out[7] = (st[7] + h) | 0;
}

/** HMAC anahtarının pad (0x36 / 0x5c) sonrası ilk blok durumu. */
function padState(key: Uint8Array, pad: number): Int32Array {
  const k = key.length > 64 ? sha256(key) : key;
  const blk = new Int32Array(16);
  for (let i = 0; i < 64; i++) {
    const byte = (i < k.length ? k[i] : 0) ^ pad;
    blk[i >> 2] |= byte << (24 - 8 * (i & 3));
  }
  const out = new Int32Array(8);
  compress(new Int32Array(IV), blk, out);
  return out;
}

const tick = () => new Promise<void>((r) => setTimeout(r, 0));

export async function pbkdf2Sha256(password: Uint8Array, salt: Uint8Array, iterations: number, dkLen: number): Promise<Uint8Array> {
  const inner = padState(password, 0x36);
  const outer = padState(password, 0x5c);
  const out = new Uint8Array(dkLen);
  const blocks = Math.ceil(dkLen / 32);

  // Mesaj blokları: 32 baytlık özet + padding (0x80, uzunluk = (64+32)*8 = 768 bit)
  const ib = new Int32Array(16); ib[8] = 0x80000000 | 0; ib[15] = 768;
  const ob = new Int32Array(16); ob[8] = 0x80000000 | 0; ob[15] = 768;
  const u = new Int32Array(8);
  const acc = new Int32Array(8);

  for (let bi = 1; bi <= blocks; bi++) {
    // U1 = HMAC(P, salt || INT(bi)) — tek seferlik, kütüphaneyle
    const s = new Uint8Array(salt.length + 4);
    s.set(salt);
    s[salt.length] = bi >>> 24; s[salt.length + 1] = bi >>> 16; s[salt.length + 2] = bi >>> 8; s[salt.length + 3] = bi;
    const u1 = hmac(sha256, password, s);
    for (let i = 0; i < 8; i++) {
      u[i] = (u1[4 * i] << 24) | (u1[4 * i + 1] << 16) | (u1[4 * i + 2] << 8) | u1[4 * i + 3];
      acc[i] = u[i];
    }
    for (let it = 1; it < iterations; it++) {
      for (let i = 0; i < 8; i++) ib[i] = u[i];
      compress(inner, ib, ob); // ob[0..7] = iç özet
      compress(outer, ob, u); // u = HMAC çıktısı
      for (let i = 0; i < 8; i++) acc[i] ^= u[i];
      if ((it & 0x3fff) === 0) await tick(); // ~16k iterasyonda bir UI'a nefes
    }
    for (let i = 0; i < 8; i++) {
      const p = (bi - 1) * 32 + 4 * i;
      const w = acc[i];
      if (p < dkLen) out[p] = w >>> 24;
      if (p + 1 < dkLen) out[p + 1] = (w >>> 16) & 0xff;
      if (p + 2 < dkLen) out[p + 2] = (w >>> 8) & 0xff;
      if (p + 3 < dkLen) out[p + 3] = w & 0xff;
    }
  }
  return out;
}
