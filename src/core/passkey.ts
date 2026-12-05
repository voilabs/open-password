/**
 * Yazılım WebAuthn doğrulayıcısı (passkey). Platformdan bağımsız: yalnızca
 * Web Crypto (ECDSA P-256 / SHA-256). Mobil/masaüstü uygulamalarda da kullanılabilir.
 *
 * Güvenlik açısından kritik kural: `origin` ve `rpId` ÇAĞIRAN tarafından
 * doğrulanmış olmalıdır (tarayıcı eklentisinde: sekmenin gerçek adresi; sayfanın
 * beyanı değil). Bu modül `isValidRpId` ile ikinci bir kontrol de yapar.
 *
 * Desteklenen: "none" attestation, ES256, keşfedilebilir (resident) kimlik bilgileri.
 */

import { registrableDomain } from './url';
import type { PasskeyCredential } from './types';

// ---------------------------------------------------------------------------
// base64url
// ---------------------------------------------------------------------------

export type Bytes = Uint8Array<ArrayBuffer>;

export function toB64url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromB64url(s: string): Bytes {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new TypeError('Geçersiz base64url.');
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const enc = new TextEncoder();

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

async function sha256(data: Uint8Array): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', data as Bytes));
}

// ---------------------------------------------------------------------------
// Minimal CBOR kodlayıcı (yalnızca ihtiyaç duyulan türler)
// ---------------------------------------------------------------------------

type CborValue = number | string | Uint8Array | Map<number | string, CborValue> | { [k: string]: CborValue };

function cborHead(major: number, n: number): Bytes {
  if (n < 24) return new Uint8Array([(major << 5) | n]);
  if (n < 0x100) return new Uint8Array([(major << 5) | 24, n]);
  if (n < 0x10000) return new Uint8Array([(major << 5) | 25, n >> 8, n & 0xff]);
  return new Uint8Array([(major << 5) | 26, (n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]);
}

export function cborEncode(v: CborValue): Bytes {
  if (typeof v === 'number') {
    if (!Number.isInteger(v)) throw new TypeError('CBOR: yalnızca tamsayı');
    return v >= 0 ? cborHead(0, v) : cborHead(1, -1 - v);
  }
  if (typeof v === 'string') {
    const b = enc.encode(v);
    return concat(cborHead(3, b.length), b);
  }
  if (v instanceof Uint8Array) return concat(cborHead(2, v.length), v);
  const entries = v instanceof Map ? [...v.entries()] : Object.entries(v);
  return concat(cborHead(5, entries.length), ...entries.flatMap(([k, val]) => [cborEncode(k), cborEncode(val)]));
}

// ---------------------------------------------------------------------------
// rpId doğrulama (WebAuthn §5.1.3 / §5.1.4)
// ---------------------------------------------------------------------------

/**
 * rpId, origin'in host'una eşit ya da onun kayıt edilebilir üst alan adı olmalı
 * (ör. login.example.com → example.com geçerli; com veya evil.com geçersiz).
 */
export function isValidRpId(rpId: string, originHost: string): boolean {
  const rp = rpId.toLowerCase();
  const host = originHost.toLowerCase();
  if (!rp || rp.includes('/') || rp.includes(':')) return false;
  if (rp === host) return true;
  if (!host.endsWith(`.${rp}`)) return false;
  // Üst alan adı en az kayıt edilebilir alan adı kadar uzun olmalı (public suffix olamaz)
  return rp.length >= registrableDomain(host).length;
}

// ---------------------------------------------------------------------------
// ECDSA imza: Web Crypto ham r||s (64 bayt) → DER (WebAuthn'ın beklediği)
// ---------------------------------------------------------------------------

function derInt(b: Uint8Array): Bytes {
  let i = 0;
  while (i < b.length - 1 && b[i] === 0) i++;
  let v = b.slice(i);
  if (v[0]! & 0x80) v = concat(new Uint8Array([0]), v);
  return concat(new Uint8Array([0x02, v.length]), v);
}

export function rawSigToDer(raw: Uint8Array): Bytes {
  const r = derInt(raw.slice(0, 32));
  const s = derInt(raw.slice(32, 64));
  return concat(new Uint8Array([0x30, r.length + s.length]), r, s);
}

// ---------------------------------------------------------------------------
// authenticatorData
// ---------------------------------------------------------------------------

const FLAG_UP = 0x01; // kullanıcı mevcut
const FLAG_UV = 0x04; // kullanıcı doğrulandı (kasa kilidi açık + onay)
const FLAG_BE = 0x08; // yedeklenebilir
const FLAG_BS = 0x10; // yedeklenmiş (GitHub senkronu)
const FLAG_AT = 0x40; // attested credential data var

/** Open Password AAGUID'i (16 bayt, sabit). Siteler doğrulayıcı adını göstermek için kullanabilir. */
export const AAGUID: Bytes = enc.encode('OpenPassword-v1!');

async function authData(rpId: string, flags: number, attested?: Uint8Array): Promise<Bytes> {
  const counter = new Uint8Array(4); // senkronlanan passkey'lerde sayaç 0 (WebAuthn'da izinli)
  return concat(await sha256(enc.encode(rpId)), new Uint8Array([flags]), counter, attested ?? new Uint8Array());
}

function coseKey(x: Uint8Array, y: Uint8Array): Bytes {
  // { 1: 2 (EC2), 3: -7 (ES256), -1: 1 (P-256), -2: x, -3: y }
  return cborEncode(
    new Map<number, CborValue>([
      [1, 2],
      [3, -7],
      [-1, 1],
      [-2, x],
      [-3, y],
    ]),
  );
}

function clientData(type: 'webauthn.create' | 'webauthn.get', challenge: string, origin: string, crossOrigin: boolean): Bytes {
  return enc.encode(JSON.stringify({ type, challenge, origin, crossOrigin }));
}

// ---------------------------------------------------------------------------
// Kayıt (navigator.credentials.create)
// ---------------------------------------------------------------------------

export interface CreateRequest {
  readonly origin: string;
  readonly rpId: string;
  readonly rpName: string;
  /** base64url */
  readonly userId: string;
  readonly userName: string;
  readonly userDisplayName: string;
  /** base64url */
  readonly challenge: string;
  readonly crossOrigin?: boolean;
}

/** Sayfaya dönecek kayıt yanıtı (tüm ikili alanlar base64url). */
export interface CreateResult {
  readonly id: string;
  readonly clientDataJSON: string;
  readonly attestationObject: string;
  readonly authenticatorData: string;
  readonly publicKey: string; // SPKI DER
  readonly publicKeyAlgorithm: -7;
  readonly transports: string[];
}

export async function createPasskey(req: CreateRequest): Promise<{ credential: PasskeyCredential; result: CreateResult }> {
  const host = new URL(req.origin).hostname;
  if (!isValidRpId(req.rpId, host)) throw new DOMException('rpId bu site için geçersiz.', 'SecurityError');
  const userHandle = fromB64url(req.userId);
  if (userHandle.length < 1 || userHandle.length > 64) throw new DOMException('Geçersiz user.id', 'TypeError');

  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const [pkcs8, rawPub, spki] = await Promise.all([
    crypto.subtle.exportKey('pkcs8', pair.privateKey),
    crypto.subtle.exportKey('raw', pair.publicKey),
    crypto.subtle.exportKey('spki', pair.publicKey),
  ]);
  const pub = new Uint8Array(rawPub); // 0x04 || x(32) || y(32)
  const credId = crypto.getRandomValues(new Uint8Array(16));

  const attested = concat(AAGUID, new Uint8Array([0, credId.length]), credId, coseKey(pub.slice(1, 33), pub.slice(33, 65)));
  const ad = await authData(req.rpId, FLAG_UP | FLAG_UV | FLAG_BE | FLAG_BS | FLAG_AT, attested);
  const attestationObject = cborEncode({ fmt: 'none', attStmt: {}, authData: ad });
  const cd = clientData('webauthn.create', req.challenge, req.origin, req.crossOrigin ?? false);

  const credential: PasskeyCredential = {
    credentialId: toB64url(credId),
    rpId: req.rpId,
    rpName: req.rpName,
    userHandle: req.userId,
    userName: req.userName,
    userDisplayName: req.userDisplayName,
    privateKey: toB64url(new Uint8Array(pkcs8)),
    alg: -7,
    createdAt: new Date().toISOString(),
  };
  return {
    credential,
    result: {
      id: credential.credentialId,
      clientDataJSON: toB64url(cd),
      attestationObject: toB64url(attestationObject),
      authenticatorData: toB64url(ad),
      publicKey: toB64url(new Uint8Array(spki)),
      publicKeyAlgorithm: -7,
      transports: ['internal', 'hybrid'],
    },
  };
}

// ---------------------------------------------------------------------------
// Giriş (navigator.credentials.get)
// ---------------------------------------------------------------------------

export interface GetRequest {
  readonly origin: string;
  readonly rpId: string;
  /** base64url */
  readonly challenge: string;
  readonly crossOrigin?: boolean;
}

export interface GetResult {
  readonly id: string;
  readonly clientDataJSON: string;
  readonly authenticatorData: string;
  readonly signature: string; // DER
  readonly userHandle: string;
}

export async function getAssertion(passkey: PasskeyCredential, req: GetRequest): Promise<GetResult> {
  const host = new URL(req.origin).hostname;
  if (!isValidRpId(req.rpId, host) || passkey.rpId !== req.rpId) {
    throw new DOMException('Bu passkey bu siteye ait değil.', 'SecurityError');
  }
  const key = await crypto.subtle.importKey('pkcs8', fromB64url(passkey.privateKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, [
    'sign',
  ]);
  const ad = await authData(req.rpId, FLAG_UP | FLAG_UV | FLAG_BE | FLAG_BS);
  const cd = clientData('webauthn.get', req.challenge, req.origin, req.crossOrigin ?? false);
  const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, concat(ad, await sha256(cd))));
  return {
    id: passkey.credentialId,
    clientDataJSON: toB64url(cd),
    authenticatorData: toB64url(ad),
    signature: toB64url(rawSigToDer(raw)),
    userHandle: passkey.userHandle,
  };
}
