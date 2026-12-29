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
  /** JSON: entry id → when the system autofill last filled it (epoch ms). */
  getUsage?(): Promise<string>;
  openSettings(): Promise<boolean>;
  /** Android: "biyometri yoksa ekran kilidi" tercihini servisin okuyacağı yere yazar (iOS'ta etkisiz). */
  setLockFallback(on: boolean): Promise<void>;
  /** iOS 26 Credential Exchange: başka bir uygulamadan gelen aktarım bekliyor mu (Android'de yok). */
  hasCredentialExchange?(): boolean;
  /** Bekleyen aktarımı FIDO CXF JSON'u olarak verir; yoksa null. Tek kullanımlık. */
  takeCredentialExchange?(): Promise<string | null>;
  addListener?(event: 'onCredentialExchange', cb: () => void): { remove(): void };
  /**
   * Android credential transfer: sistem seçicisini açar, seçilen sağlayıcının (ör. Google Password Manager)
   * verilerini FIDO CXF JSON'u olarak verir; vazgeçilirse null. Hata kodları: ERR_NO_EXPORTER, ERR_CREDENTIAL_TRANSFER.
   */
  importCredentials?(): Promise<string | null>;
}

/** Expo Go'da (yerel modül yok) null. */
export const OpAutofill = requireOptionalNativeModule<NativeAutofill>('OpAutofill');
