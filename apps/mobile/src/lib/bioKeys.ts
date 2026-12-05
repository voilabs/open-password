/**
 * Biyometrik kasa anahtarları — tek Face ID / parmak izi ile tüm kasalar.
 *
 * Kasa anahtarları (ana parola DEĞİL; PBKDF2'den türetilmiş AES anahtarı) cihazda bir
 * açık anahtarla sarılır (ECIES: X25519 + HKDF-SHA256 + AES-256-GCM) ve AsyncStorage'da tutulur.
 * Özel anahtar yalnızca Keychain/Keystore'da, biyometri korumalı ve bu cihaza bağlı saklanır.
 *
 *  - Sarmak (yeni kasa, parola değişimi) açık anahtar yeterli → biyometri istemi gerekmez.
 *  - Açmak tek bir biyometri istemi: özel anahtar okunur, tüm sarılı anahtarlar çözülür.
 *  - Ana parola hiçbir yerde saklanmaz; sarılı veri cihaz dışında işe yaramaz.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';
import i18n from '../i18n';
import { OpAutofill } from '../../modules/op-autofill';
import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { gcm } from '@noble/ciphers/aes.js';

const PRIV = 'op_bio_priv';
const PUB = 'op-bio-pub';
const WRAPPED = 'op-bio-wrapped';
/** 'os' = anahtar deposunun kendi biyometri koruması; 'app' = uygulama içi istem + cihaza bağlı depo. */
const MODE = 'op-bio-mode';
const INFO = new TextEncoder().encode('open-password/bio-wrap/v1');

/**
 * Expo Go'nun Info.plist'inde NSFaceIDUsageDescription yok → Keychain'in biyometri ACL'i
 * (requireAuthentication) kullanılamıyor. Expo Go'da özel anahtar cihaz kilidine bağlı
 * Keychain kaydında durur, erişim uygulama içi biyometri istemiyle korunur.
 * Gerçek derlemede (dev build / mağaza) Keychain'in kendi biyometri koruması kullanılır.
 */
const EXPO_GO = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
const KEYCHAIN_OPTS: SecureStore.SecureStoreOptions = EXPO_GO
  ? { keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY }
  : { requireAuthentication: true, keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY, authenticationPrompt: 'Open Password' };

const APP_OPTS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY };

/**
 * Yalnızca biyometri (Face ID / Touch ID / parmak izi / yüz): cihaz PIN'ine düşülmez.
 * İptal ya da başarısızlıkta kullanıcı kilit ekranındaki ana parola alanına döner (Proton Pass gibi).
 */
const LOCK_FALLBACK = 'op-bio-lock-fallback';
let lockFallback: boolean | null = null;

/** "Biyometri yoksa ekran kilidini kullan" (Android). Varsayılan kapalı. */
export async function getLockFallback(): Promise<boolean> {
  if (lockFallback == null) lockFallback = Platform.OS === 'android' && (await AsyncStorage.getItem(LOCK_FALLBACK)) === '1';
  return lockFallback;
}
export async function setLockFallback(on: boolean): Promise<void> {
  lockFallback = on;
  await AsyncStorage.setItem(LOCK_FALLBACK, on ? '1' : '0');
  // Android autofill servisi AsyncStorage okuyamaz → tercihi yerel tarafa yansıt (SharedPreferences)
  await OpAutofill?.setLockFallback(on).catch(() => undefined);
}

export function bioPromptOptions(prompt: string): LocalAuthentication.LocalAuthenticationOptions {
  // Ekran kilidi yedeği açıksa (Android): uygulamalara açık biyometri yoksa istem PIN / desene düşer.
  if (lockFallback) return { promptMessage: prompt, disableDeviceFallback: false, biometricsSecurityLevel: 'weak' };
  // Expo Go'nun Info.plist'inde Face ID izni yok: orada iOS biyometriyi reddeder, yalnızca cihaz
  // parolası çalışır. Geliştirme sırasında kilitlenmemek için Expo Go'da cihaz parolasına izin verilir.
  return {
    promptMessage: prompt,
    disableDeviceFallback: !EXPO_GO,
    fallbackLabel: EXPO_GO ? undefined : '',
    cancelLabel: i18n.t('useMasterPassword'),
    biometricsSecurityLevel: 'weak',
  };
}

const CANCELS = new Set(['user_cancel', 'system_cancel', 'app_cancel', 'user_fallback']);

/** Başarıda true, kullanıcı vazgeçince false; gerçek bir hata varsa kodunu (ör. not_enrolled) taşıyan hata fırlatır. */
async function appPrompt(prompt: string): Promise<boolean> {
  await getLockFallback();
  const r = await LocalAuthentication.authenticateAsync(bioPromptOptions(prompt));
  if (r.success) return true;
  if (CANCELS.has(r.error)) return false;
  throw new Error(`${i18n.t('biometricUnlock')}: ${r.error}`);
}

/**
 * Android'de Keystore'un biyometri koruması yalnızca "güçlü" biyometriyle (çoğu parmak izi) çalışır;
 * birçok telefondaki yüz tanıma "zayıf" sayılır. Güçlü biyometri yoksa uygulama içi isteme düşülür.
 */
async function osProtectionUsable(): Promise<boolean> {
  if (EXPO_GO) return false;
  if (Platform.OS !== 'android') return true;
  return (await LocalAuthentication.getEnrolledLevelAsync()) >= LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG;
}

async function readPrivate(prompt: string): Promise<string | null> {
  const mode = (await AsyncStorage.getItem(MODE)) ?? (EXPO_GO ? 'app' : 'os');
  if (mode === 'app') {
    if (!(await appPrompt(prompt))) return null;
    return SecureStore.getItemAsync(PRIV, APP_OPTS);
  }
  return SecureStore.getItemAsync(PRIV, { requireAuthentication: true, authenticationPrompt: prompt });
}

/** Cihazda kullanılabilir biyometri var mı (Android'de zayıf yüz tanıma da sayılır). */
export async function biometricAvailable(): Promise<boolean> {
  // Android: parmak izi ve uygulamalara açık yüz tanıma sayılır. Bazı üreticilerin yüz tanıması
  // yalnızca ekran kilidi içindir; onu sistem uygulamalara hiç vermez.
  const [enrolled, level] = await Promise.all([
    LocalAuthentication.isEnrolledAsync().catch(() => false),
    LocalAuthentication.getEnrolledLevelAsync().catch(() => LocalAuthentication.SecurityLevel.NONE),
  ]);
  if (enrolled || level >= LocalAuthentication.SecurityLevel.BIOMETRIC_WEAK) return true;
  return (await getLockFallback()) && level >= LocalAuthentication.SecurityLevel.SECRET;
}

interface Wrapped { epk: string; iv: string; ct: string }
type Store = Record<string, Wrapped>;

const b64 = (u: Uint8Array): string => {
  let s = '';
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s);
};
const unb64 = (s: string): Uint8Array => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));

function kdf(shared: Uint8Array, epk: Uint8Array, pub: Uint8Array): Uint8Array {
  const salt = new Uint8Array(epk.length + pub.length);
  salt.set(epk);
  salt.set(pub, epk.length);
  return hkdf(sha256, shared, salt, INFO, 32);
}

async function readStore(): Promise<Store> {
  const raw = await AsyncStorage.getItem(WRAPPED);
  return raw ? (JSON.parse(raw) as Store) : {};
}

export class BioCancelledError extends Error {
  constructor() {
    super('cancelled');
    this.name = 'BioCancelledError';
  }
}

/**
 * Biyometri açıldığında: yeni anahtar çifti üretir, eski sarılı anahtarları temizler.
 * Kimlik doğrulama tek istemle yapılır: anahtar deposu korumalıysa yazma istemi, değilse uygulama istemi.
 * verified: çağıran zaten biyometri doğruladıysa (eski şemadan taşıma) istem tekrarlanmaz.
 */
export async function enableBioKeys(verified = false): Promise<void> {
  const priv = x25519.utils.randomSecretKey();
  const pub = x25519.getPublicKey(priv);
  let mode: 'os' | 'app' = 'app';
  if (await osProtectionUsable()) {
    try {
      await SecureStore.setItemAsync(PRIV, b64(priv), KEYCHAIN_OPTS);
      mode = 'os';
    } catch (e) {
      // Kullanıcı istemi iptal ettiyse dur; başka bir sebeple (zayıf biyometri vb.) uygulama istemine düş
      if (/cancel/i.test((e as Error).message)) {
        priv.fill(0);
        throw new BioCancelledError();
      }
    }
  }
  if (mode === 'app') {
    if (!verified && !(await appPrompt('Open Password'))) {
      priv.fill(0);
      throw new BioCancelledError();
    }
    await SecureStore.setItemAsync(PRIV, b64(priv), APP_OPTS);
  }
  priv.fill(0);
  await AsyncStorage.multiSet([[PUB, b64(pub)], [WRAPPED, '{}'], [MODE, mode]]);
}

export async function disableBioKeys(): Promise<void> {
  await SecureStore.deleteItemAsync(PRIV);
  await AsyncStorage.multiRemove([PUB, WRAPPED, MODE]);
}

export async function hasBioKeys(): Promise<boolean> {
  return (await AsyncStorage.getItem(PUB)) != null;
}

/** Kasa anahtarını sarar (istem yok). rawKey: exportRawKey çıktısı (base64). */
export async function wrapVaultKey(vaultId: string, rawKey: string): Promise<void> {
  const pubB64 = await AsyncStorage.getItem(PUB);
  if (!pubB64) return;
  const pub = unb64(pubB64);
  const eph = x25519.utils.randomSecretKey();
  const epk = x25519.getPublicKey(eph);
  const key = kdf(x25519.getSharedSecret(eph, pub), epk, pub);
  eph.fill(0);
  const iv = rand(12);
  const ct = gcm(key, iv, new TextEncoder().encode(vaultId)).encrypt(new TextEncoder().encode(rawKey));
  key.fill(0);
  const store = await readStore();
  store[vaultId] = { epk: b64(epk), iv: b64(iv), ct: b64(ct) };
  await AsyncStorage.setItem(WRAPPED, JSON.stringify(store));
}

export async function forgetVaultKey(vaultId: string): Promise<void> {
  const store = await readStore();
  delete store[vaultId];
  await AsyncStorage.setItem(WRAPPED, JSON.stringify(store));
}

/** Tek biyometri istemiyle tüm sarılı kasa anahtarlarını çözer (kasa kimliği → base64 anahtar). */
export async function unwrapAll(prompt: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const [store, pubB64] = await Promise.all([readStore(), AsyncStorage.getItem(PUB)]);
  if (!pubB64 || !Object.keys(store).length) return out;
  const privB64 = await readPrivate(prompt);
  if (!privB64) return out;
  const priv = unb64(privB64);
  const pub = unb64(pubB64);
  try {
    for (const [id, w] of Object.entries(store)) {
      try {
        const epk = unb64(w.epk);
        const key = kdf(x25519.getSharedSecret(priv, epk), epk, pub);
        const pt = gcm(key, unb64(w.iv), new TextEncoder().encode(id)).decrypt(unb64(w.ct));
        key.fill(0);
        out.set(id, String.fromCharCode(...pt)); // base64 = ASCII (Hermes'te TextDecoder yok)
        pt.fill(0);
      } catch {
        // bozuk / eski kayıt: atla (o kasa parolayla açılır)
      }
    }
  } finally {
    priv.fill(0);
  }
  return out;
}
