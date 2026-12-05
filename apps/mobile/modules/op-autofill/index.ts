import { requireOptionalNativeModule } from 'expo-modules-core';

export interface AutofillStatus {
  /** Cihaz destekliyor mu (iOS: App Group var; Android: 12+). */
  supported: boolean;
  /** Sistem ayarında Open Password seçili mi. */
  enabled: boolean;
  /** Güvenlik çipinde autofill anahtarı var mı. */
  hasKey: boolean;
}

interface NativeAutofill {
  isSupported(): boolean;
  getStatus(): Promise<AutofillStatus>;
  ensureKey(): Promise<string>;
  writeVault(vaultId: string, json: string): Promise<void>;
  removeVault(vaultId: string): Promise<void>;
  reset(): Promise<void>;
  openSettings(): Promise<boolean>;
  /** Android: "biyometri yoksa ekran kilidi" tercihini servisin okuyacağı yere yazar (iOS'ta etkisiz). */
  setLockFallback(on: boolean): Promise<void>;
}

/** Expo Go'da (yerel modül yok) null. */
export const OpAutofill = requireOptionalNativeModule<NativeAutofill>('OpAutofill');
