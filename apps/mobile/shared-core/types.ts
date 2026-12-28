/**
 * Çekirdek veri modelleri. Platformdan bağımsızdır (tarayıcı/DOM API'si yok).
 */

/** RFC 4122 v4 UUID (tip seviyesinde etiketlenmiş string). */
export type UUID = string & { readonly __brand: 'UUID' };

/** Base64 (standart alfabe, padding'li) string. */
export type Base64 = string & { readonly __brand: 'Base64' };

/** ISO-8601 zaman damgası. */
export type ISODateString = string;

// ---------------------------------------------------------------------------
// Kasa kayıtları (şifresiz / çözülmüş hâl — yalnızca RAM'de yaşar)
// ---------------------------------------------------------------------------

export type TotpAlgorithm = 'SHA1' | 'SHA256' | 'SHA512';

export interface TotpConfig {
  /** Base32 secret (boşluksuz, büyük harf). */
  readonly secret: string;
  readonly algorithm: TotpAlgorithm;
  readonly digits: 6 | 7 | 8;
  /** Saniye cinsinden periyot (genellikle 30). */
  readonly period: number;
  readonly issuer?: string;
  readonly label?: string;
}

export interface CustomField {
  readonly name: string;
  readonly value: string;
  readonly hidden: boolean;
}

/**
 * Kasada saklanan passkey (WebAuthn, ES256 / P-256). Özel anahtar yalnızca
 * kasa şifrelemesiyle korunur; kasa dışına asla şifresiz çıkmaz.
 */
export interface PasskeyCredential {
  /** base64url */
  readonly credentialId: string;
  readonly rpId: string;
  readonly rpName: string;
  /** base64url — sitenin verdiği user.id */
  readonly userHandle: string;
  readonly userName: string;
  readonly userDisplayName: string;
  /** PKCS#8 DER, base64url */
  readonly privateKey: string;
  /** COSE algoritması; şimdilik yalnızca -7 (ES256) */
  readonly alg: -7;
  readonly createdAt: ISODateString;
}

export interface PasswordHistoryItem {
  readonly password: string;
  readonly changedAt: ISODateString;
}

export interface VaultEntry {
  readonly id: UUID;
  readonly title: string;
  readonly username: string;
  /** E-posta (kullanıcı adından ayrı; boş olabilir). */
  readonly email?: string;
  readonly password: string;
  /** Eşleştirme için URL listesi (ilk eleman birincil). */
  readonly urls: readonly string[];
  /**
   * How widely this login applies (see UrlMatchMode in url.ts): 'host' = only the saved host
   * (and its www. twin), 'domain' = the whole registrable domain, 'origin' / 'prefix' / 'exact' = stricter URL rules. Unset = the app's default.
   */
  readonly matchMode?: 'host' | 'domain' | 'origin' | 'prefix' | 'exact';
  readonly notes: string;
  readonly totp?: TotpConfig;
  readonly passkeys?: readonly PasskeyCredential[];
  readonly tags: readonly string[];
  readonly customFields: readonly CustomField[];
  readonly favorite: boolean;
  /** Site icon as a small image data URL, saved by the browser extension from Chrome's favicon cache. */
  readonly icon?: string;
  readonly passwordHistory?: readonly PasswordHistoryItem[];
  readonly deletedAt?: ISODateString;
  readonly createdAt: ISODateString;
  readonly updatedAt: ISODateString;
}

/** Yeni kayıt oluştururken kullanıcının sağladığı alanlar. */
export type VaultEntryInput = Omit<VaultEntry, 'id' | 'createdAt' | 'updatedAt' | 'passwordHistory' | 'deletedAt'>;

// ---------------------------------------------------------------------------
// Şifreli dosya formatı: vault/{uuid}.enc
// ---------------------------------------------------------------------------

export const ENCRYPTED_FILE_VERSION = 1 as const;

export interface EncryptedFile {
  readonly v: typeof ENCRYPTED_FILE_VERSION;
  readonly salt: Base64;
  readonly iv: Base64;
  readonly data: Base64;
}

// ---------------------------------------------------------------------------
// Kasa meta verisi (vault/meta.json — şifresiz ama gizli bilgi içermez)
// ---------------------------------------------------------------------------

/** Legacy KDF used by vaults created before 0.3.1. Still opens, never created anew. */
export interface Pbkdf2KdfParams {
  readonly algorithm: 'PBKDF2';
  readonly hash: 'SHA-256';
  readonly iterations: number;
  readonly salt: Base64;
}

/** Argon2id (RFC 9106, v1.3). `memory` is in KiB, `iterations` is the pass count. */
export interface Argon2idKdfParams {
  readonly algorithm: 'Argon2id';
  readonly memory: number;
  readonly iterations: number;
  readonly parallelism: number;
  readonly salt: Base64;
}

export type KdfParams = Pbkdf2KdfParams | Argon2idKdfParams;

export interface VaultMeta {
  readonly v: typeof ENCRYPTED_FILE_VERSION;
  readonly kdf: KdfParams;
  /**
   * Bilinen bir sabitin şifreli hâli. Master password doğrulaması için
   * kullanılır (yanlış şifre → GCM auth hatası).
   */
  readonly verifier: EncryptedFile;
  readonly createdAt: ISODateString;
}

// ---------------------------------------------------------------------------
// Senkronizasyon
// ---------------------------------------------------------------------------

export interface GitHubConfig {
  /** "kullanici/repo" formatında. */
  readonly repo: string;
  readonly token: string;
  readonly branch: string;
}

export interface GitLabConfig {
  /** ör. https://gitlab.com veya kendi sunucunuz */
  readonly baseUrl: string;
  /** "grup/proje" veya sayısal proje kimliği */
  readonly project: string;
  readonly token: string;
  readonly branch: string;
}

export interface WebDavConfig {
  /** Kasa klasörünün tam adresi, ör. https://bulut.ornek.com/remote.php/dav/files/ali/OpenPassword/ */
  readonly url: string;
  readonly username: string;
  readonly password: string;
}

export interface DesktopConfig {
  /** Masaüstü uygulaması yerel sunucu adresi, ör. http://127.0.0.1:43110 */
  readonly url: string;
  /** Eşleştirme anahtarı (Bearer token; boş bırakılabilir). */
  readonly token: string;
}

/** Kasanın nerede saklanacağı. Tüm seçeneklerde veriler cihazdan şifreli çıkar. */
export type StorageConfig =
  | { readonly kind: 'local' }
  | ({ readonly kind: 'github' } & GitHubConfig)
  | ({ readonly kind: 'gitlab' } & GitLabConfig)
  | ({ readonly kind: 'webdav' } & WebDavConfig)
  | ({ readonly kind: 'desktop' } & DesktopConfig);

export type StorageKind = StorageConfig['kind'];

/** Yerel önbellekte tutulan şifreli dosya + GitHub blob SHA'sı. */
export interface CachedEncryptedFile {
  readonly id: UUID;
  readonly file: EncryptedFile;
  /** GitHub blob SHA (henüz push edilmediyse null). */
  readonly sha: string | null;
  readonly dirty: boolean;
  readonly deleted: boolean;
  readonly updatedAt: ISODateString;
}

// ---------------------------------------------------------------------------
// Genel yardımcı tipler
// ---------------------------------------------------------------------------

export type Result<T, E extends Error = Error> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };
