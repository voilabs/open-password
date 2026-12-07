import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type { StorageConfig } from '@core/types';
import { DEFAULT_PASSWORD_OPTIONS, type PasswordOptions } from '@core/generator';

export type ThemeMode = 'auto' | 'light' | 'dark';
import type { Lang } from '../i18n/languages';
export type { Lang };

export interface AppSettings {
  theme: ThemeMode;
  lang: Lang | 'auto';
  /** Dakika; 0 = arka plana geçince hemen kilitle. */
  autoLockMinutes: number;
  clipboardClearSeconds: number;
  biometric: boolean;
  generator: PasswordOptions;
  /** Kasa değiştirince öncekini kilitleme; liste ve aramada tüm açık kasaları göster. */
  keepVaultsUnlocked: boolean;
  /** Sistem autofill'i (iOS AutoFill / Android otomatik doldurma) için şifreli anlık görüntü yazılsın mı. */
  autofill: boolean;
  /** Download missing site icons from the sites themselves (once per site, no cookies). */
  siteIcons: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'auto',
  lang: 'auto',
  autoLockMinutes: 5,
  clipboardClearSeconds: 30,
  biometric: false,
  generator: DEFAULT_PASSWORD_OPTIONS,
  keepVaultsUnlocked: true,
  autofill: false,
  siteIcons: true,
};

const SETTINGS_KEY = 'op-settings';
const STORAGE_KEY = 'op_storage_config';
const BIO_KEY = 'op_bio_key';

export async function loadSettings(): Promise<AppSettings> {
  const raw = await AsyncStorage.getItem(SETTINGS_KEY);
  return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
}
export async function saveSettings(s: AppSettings): Promise<void> {
  await AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export const DEFAULT_VAULT_ID = 'default';
/** Varsayılan kasa eski anahtarları kullanır (önceki kurulumlar aynen çalışır); diğerleri _<id> ekiyle. */
const sk = (base: string, vaultId: string) => (vaultId === DEFAULT_VAULT_ID ? base : `${base}_${vaultId}`);

/** Depolama yapılandırması token içerebilir → Keychain/Keystore. */
export async function loadStorageConfig(vaultId = DEFAULT_VAULT_ID): Promise<StorageConfig | null> {
  const raw = await SecureStore.getItemAsync(sk(STORAGE_KEY, vaultId));
  return raw ? (JSON.parse(raw) as StorageConfig) : null;
}
export async function saveStorageConfig(cfg: StorageConfig | null, vaultId = DEFAULT_VAULT_ID): Promise<void> {
  if (cfg) await SecureStore.setItemAsync(sk(STORAGE_KEY, vaultId), JSON.stringify(cfg));
  else await SecureStore.deleteItemAsync(sk(STORAGE_KEY, vaultId));
}

/** Biyometrik açma: ham kasa anahtarı, biyometri korumalı Keychain/Keystore kaydında. */
export async function saveBioKey(rawKey: string, vaultId = DEFAULT_VAULT_ID): Promise<void> {
  await SecureStore.setItemAsync(sk(BIO_KEY, vaultId), rawKey, {
    requireAuthentication: true,
    keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
    authenticationPrompt: 'Open Password',
  });
}
export async function loadBioKey(prompt: string, vaultId = DEFAULT_VAULT_ID): Promise<string | null> {
  return SecureStore.getItemAsync(sk(BIO_KEY, vaultId), { requireAuthentication: true, authenticationPrompt: prompt });
}
export async function clearBioKey(vaultId = DEFAULT_VAULT_ID): Promise<void> {
  await SecureStore.deleteItemAsync(sk(BIO_KEY, vaultId));
}
