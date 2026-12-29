/**
 * Sistem autofill'i için kasa anlık görüntüsü (v1) — uygulama yazar, iOS uzantısı / Android servisi okur.
 *
 * Güvenlik modeli:
 *  - Cihazın güvenlik çipinde (Secure Enclave / Android Keystore) bir P-256 anahtar çifti üretilir.
 *    Özel anahtar çipten çıkmaz ve kullanımı biyometri / cihaz kodu ister.
 *  - Uygulama yalnızca AÇIK anahtarı bilir: her yazımda geçici bir anahtarla ECDH yapar,
 *    HKDF-SHA256 ile AES-256-GCM anahtarı türetir ve her kaydın sırlarını ayrı IV ile şifreler.
 *    → Yazmak biyometri istemez; çözmek yalnızca çipteki anahtarla mümkündür.
 *  - Dosyadaki açık alanlar yalnızca eşleştirme ve listeleme içindir (başlık, kullanıcı adı, alan adları, site ikonu).
 *    Parola, TOTP ve geçiş anahtarı özel anahtarları her zaman şifrelidir.
 *  - Ana parola ve kasa anahtarı yerel koda hiç verilmez.
 *
 * Kriptografi (Swift: CryptoKit, Kotlin: javax.crypto ile birebir aynı):
 *   shared = ECDH(eph, pub).x                      (32 bayt)
 *   key    = HKDF-SHA256(ikm=shared, salt=epk‖pub, info="open-password/autofill/v1", 32)
 *   ct     = AES-256-GCM(key, iv=12 bayt rastgele, aad="<vaultId>/<entryId>")  (ct‖tag)
 */
import { p256 } from '@noble/curves/nist.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { gcm } from '@noble/ciphers/aes.js';
import type { VaultEntry } from '@core/types';
import { parseHost, registrableDomain } from '@core/url';
import { toOtpauthUri } from '@core/totp';
import { isEntryIcon } from '@core/site-icon';

export const FORMAT_VERSION = 1;
const INFO = new TextEncoder().encode('open-password/autofill/v1');

export interface PasskeyIdentity {
  credentialId: string; // base64url
  rpId: string;
  userName: string;
  userHandle: string; // base64url
}

export interface SnapshotItem {
  id: string;
  title: string;
  /** Kullanıcı adı, yoksa e-posta (doldurulacak hesap adı). */
  user: string;
  /** HTTPS (veya şemasız) URL'lerin ana bilgisayarları. */
  hosts: string[];
  /** Kayıtlı alan adları (registrableDomain) — alan adı düzeyi eşleştirme için. */
  domains: string[];
  /** android://<paket> URL'lerinden açıkça bağlanmış Android uygulamaları. */
  packages: string[];
  passkeys: PasskeyIdentity[];
  /** Site ikonu (küçük data URL); yalnızca listede gösterilir. */
  icon?: string;
  iv: string;
  ct: string;
}

export interface VaultSnapshot {
  v: typeof FORMAT_VERSION;
  vaultId: string;
  vaultName: string;
  /** Geçici açık anahtar, sıkıştırılmamış (65 bayt) base64. */
  epk: string;
  items: SnapshotItem[];
}

/** Şifreli kısım. */
export interface SnapshotSecret {
  username: string;
  email: string;
  password: string;
  totp?: string;
  passkeys?: { credentialId: string; privateKey: string }[];
}

export const b64 = (u: Uint8Array): string => {
  let s = '';
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s);
};
export const unb64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

export function deriveKey(sharedX: Uint8Array, epk: Uint8Array, pub: Uint8Array): Uint8Array {
  const salt = new Uint8Array(epk.length + pub.length);
  salt.set(epk);
  salt.set(pub, epk.length);
  return hkdf(sha256, sharedX, salt, INFO, 32);
}

/** HTTPS kuralı: açıkça http:// olan URL'ler autofill'e girmez (eklentideki gibi). */
function httpsHost(url: string): string | null {
  if (/^http:\/\//i.test(url.trim())) return null;
  return parseHost(url);
}

export function packagesOf(urls: readonly string[]): string[] {
  return urls.map((u) => /^android:\/\/([\w.]+)/i.exec(u.trim())?.[1]?.toLowerCase()).filter((x): x is string => !!x);
}

/** Bir kasanın kayıtlarını autofill anlık görüntüsüne çevirir ve sırları şifreler. */
export function buildSnapshot(
  vaultId: string,
  vaultName: string,
  entries: readonly VaultEntry[],
  publicKeyB64: string,
  random: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n)),
): VaultSnapshot {
  const pub = unb64(publicKeyB64);
  const ephPriv = p256.utils.randomSecretKey();
  const epk = p256.getPublicKey(ephPriv, false);
  const shared = p256.getSharedSecret(ephPriv, pub).slice(1); // sıkıştırılmış noktadan x koordinatı
  ephPriv.fill(0);
  const key = deriveKey(shared, epk, pub);
  shared.fill(0);

  const items: SnapshotItem[] = [];
  for (const e of entries) {
    if (e.deletedAt) continue;
    const hosts = [...new Set(e.urls.map(httpsHost).filter((h): h is string => !!h))];
    const packages = packagesOf(e.urls);
    const passkeys = (e.passkeys ?? []).map((p) => ({ credentialId: p.credentialId, rpId: p.rpId, userName: p.userName, userHandle: p.userHandle }));
    if (!hosts.length && !packages.length && !passkeys.length) continue; // doldurulacak yeri yok
    if (!e.password && !passkeys.length) continue;
    const secret: SnapshotSecret = {
      username: e.username,
      email: e.email ?? '',
      password: e.password,
      ...(e.totp ? { totp: toOtpauthUri(e.totp) } : {}),
      ...(e.passkeys?.length ? { passkeys: e.passkeys.map((p) => ({ credentialId: p.credentialId, privateKey: p.privateKey })) } : {}),
    };
    const iv = random(12);
    const ct = gcm(key, iv, new TextEncoder().encode(`${vaultId}/${e.id}`)).encrypt(new TextEncoder().encode(JSON.stringify(secret)));
    items.push({
      id: e.id,
      title: e.title,
      user: e.username || e.email || '',
      hosts,
      domains: [...new Set(hosts.map(registrableDomain))],
      packages,
      passkeys,
      ...(isEntryIcon(e.icon) ? { icon: e.icon } : {}),
      iv: b64(iv),
      ct: b64(ct),
    });
  }
  key.fill(0);
  return { v: FORMAT_VERSION, vaultId, vaultName, epk: b64(epk), items };
}

/** Test ve doğrulama için: özel anahtarla bir kaydı çözer (yerel kodun yaptığının aynısı). */
export function openItem(snap: VaultSnapshot, item: SnapshotItem, privateKey: Uint8Array): SnapshotSecret {
  const epk = unb64(snap.epk);
  const pub = p256.getPublicKey(privateKey, false);
  const key = deriveKey(p256.getSharedSecret(privateKey, epk).slice(1), epk, pub);
  const pt = gcm(key, unb64(item.iv), new TextEncoder().encode(`${snap.vaultId}/${item.id}`)).decrypt(unb64(item.ct));
  return JSON.parse(new TextDecoder().decode(pt)) as SnapshotSecret;
}
