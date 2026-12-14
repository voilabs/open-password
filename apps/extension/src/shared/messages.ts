/**
 * Popup ↔ background tip güvenli mesaj protokolü.
 */

import type { SyncReport } from '@core/storage/github';
import type { StorageConfig, StorageKind, TotpConfig, UUID, VaultEntry, VaultEntryInput } from '@core/types';
import type { MatchedEntry } from '@core/vault';

export type VaultStatus = 'uninitialized' | 'locked' | 'unlocked';
export type ThemePreference = 'system' | 'light' | 'dark';

export interface ExtensionPrefs {
  readonly loginAutofill: boolean;
  readonly otpAutofill: boolean;
  readonly autoCopyTotp: boolean;
  readonly promptAutoSave: boolean;
  readonly suggestPasswords: boolean;
  readonly copyGeneratedPassword: boolean;
  readonly savePasskeys: boolean;
  readonly authPasskeys: boolean;
  readonly showFavicons: boolean;
  /** Kasa değiştirince öncekini kilitleme; doldururken tüm açık kasalarda ara. */
  readonly keepVaultsUnlocked: boolean;
  /**
   * Logins without their own setting apply to the whole registrable domain (a.example.com's login
   * also on b.example.com). Off: only the saved host and its www. twin.
   */
  readonly matchWholeDomain: boolean;
}

export const DEFAULT_PREFS: ExtensionPrefs = {
  loginAutofill: true,
  otpAutofill: true,
  autoCopyTotp: true,
  promptAutoSave: true,
  suggestPasswords: true,
  copyGeneratedPassword: true,
  savePasskeys: true,
  authPasskeys: true,
  showFavicons: true,
  keepVaultsUnlocked: true,
  matchWholeDomain: false,
};

/**
 * An existing entry the user can attach a new password or passkey to, instead of saving a new
 * entry. Only titles and account names: never passwords.
 */
export interface SaveCandidate {
  readonly id: UUID;
  readonly title: string;
  readonly username: string;
  readonly email: string;
  readonly vaultId: string;
  /** Site shown under the account (the entry's first host). */
  readonly host: string;
  readonly passkeys: number;
  /** ISO time of the last change, shown when two rows would otherwise look the same. */
  readonly updatedAt: string;
}

export interface VaultRef {
  readonly id: string;
  readonly name: string;
}

export interface VaultSummary extends VaultRef {
  /** Depolama etiketi (repo, sunucu…) */
  readonly label: string | null;
  readonly initialized: boolean;
  /** Bellekte açık mı (etkin kasa veya açık tutulan). */
  readonly open: boolean;
  /** Açıksa kayıt sayısı. */
  readonly count: number | null;
}

export interface StateInfo {
  readonly status: VaultStatus;
  readonly repo: string | null;
  readonly lastSync: string | null;
  readonly autoLockMinutes: number;
  /** Kopyalanan şifrenin panodan temizlenme süresi (sn; 0 = kapalı). */
  readonly clipboardClearSeconds: number;
  /** Doldurduktan sonra formu otomatik gönder (varsayılan: açık). */
  readonly autoSubmit: boolean;
  /** Depolama türü (local → senkron yok) */
  readonly storageKind: StorageKind | null;
  /** Masaüstü yerel sunucusu seçiliyse çevrimiçi durumu (diğerlerinde null). */
  readonly desktopOnline: boolean | null;
  /** Tema tercihi. */
  readonly theme: ThemePreference;
  /** "Bu sitede asla kaydetme" / duraklatma listesi. */
  readonly neverSaveHosts: readonly string[];
  /** Ayrıntılı eklenti davranış tercihleri. */
  readonly prefs: ExtensionPrefs;
  /** Bu cihaza bağlı tüm kasalar. */
  readonly vaults: readonly VaultSummary[];
  readonly activeVault: string;
}

export interface SetupParams {
  readonly storage: StorageConfig;
  readonly masterPassword: string;
  /** true: yeni kasa oluştur; false: depolamadaki mevcut kasaya bağlan. */
  readonly createNew: boolean;
}

/** İstek tipi → yanıt tipi eşlemesi. */
export interface MessageMap {
  getState: { req: Record<string, never>; res: StateInfo };
  'vaults:switch': { req: { id: string }; res: StateInfo };
  'vaults:add': { req: { name: string }; res: StateInfo };
  'vaults:rename': { req: { id: string; name: string }; res: StateInfo };
  'vaults:remove': { req: { id: string }; res: StateInfo };
  /** Kasadaki tüm kayıtları kalıcı siler (ad + ana şifre ile onay). */
  emptyVault: { req: { vaultId: string; masterPassword: string; confirmName: string }; res: StateInfo };
  /** Popup açılışı için TEK istek: durum + tüm kayıtlar + aktif sekme eşleşmeleri. */
  bootstrap: { req: Record<string, never>; res: Bootstrap };
  setup: { req: SetupParams; res: StateInfo };
  /** Bu kasanın depolama ayarlarını ana parolayla şifreli bir bağlantı koduna çevirir. */
  'link:create': { req: { masterPassword: string }; res: { code: string } };
  unlock: { req: { masterPassword: string }; res: StateInfo };
  lock: { req: Record<string, never>; res: StateInfo };
  activity: { req: Record<string, never>; res: null };
  listEntries: { req: { query?: string }; res: VaultEntry[] };
  matchUrl: { req: { url: string }; res: MatchedEntry[] };
  saveEntry: { req: { id?: UUID; input: VaultEntryInput; vaultId?: string }; res: VaultEntry };
  importEntries: { req: { entries: VaultEntryInput[] }; res: { added: number } };
  deleteEntry: { req: { id: UUID; permanent?: boolean }; res: null };
  restoreEntry: { req: { id: UUID }; res: VaultEntry };
  /** Merges duplicate entries of one vault into `keepId`; the others go to the trash. */
  mergeEntries: { req: { keepId: UUID; mergeIds: UUID[] }; res: VaultEntry };
  sync: { req: Record<string, never>; res: SyncReport };
  setAutoLock: { req: { minutes: number }; res: StateInfo };
  setClipboardClear: { req: { seconds: number }; res: StateInfo };
  setAutoSubmit: { req: { enabled: boolean }; res: StateInfo };
  setTheme: { req: { theme: ThemePreference }; res: StateInfo };
  setPrefs: { req: Partial<ExtensionPrefs>; res: StateInfo };
  addNeverSave: { req: { host: string }; res: StateInfo };
  removeNeverSave: { req: { host: string }; res: StateInfo };
  changeMasterPassword: { req: { currentPassword: string; newPassword: string }; res: StateInfo };
  /** Sayfada QR seçicisini başlatır (popup ardından kapanır). */
  qrStart: { req: { tabId: number; draft: QrDraft }; res: null };
  /** Depolamayı değiştirir: tüm şifreli kayıtları yeni yere yükler (master password ile onay). */
  'content:qr-region': {
    req: { rect: { x: number; y: number; w: number; h: number }; viewportWidth: number; viewportHeight: number };
    res: null;
  };
  'content:qr-cancel': { req: Record<string, never>; res: null };
  autofill: { req: { tabId: number; entryId: UUID }; res: { filled: boolean } };
  resetDevice: { req: Record<string, never>; res: StateInfo };

  // ---- Sayfa içi (inline) autofill kartı ----
  // Content script yalnızca 'inline:check' gönderebilir ve sadece true/false alır;
  // kayıt verisi sayfaya hiç girmez — yalnızca izole eklenti iframe'ine gider.
  /** otp: sayfada 2FA kodu alanı var; newPassword: kayıt / yeni şifre alanı var */
  'inline:check': { req: { otp?: boolean; newPassword?: boolean }; res: { mode: CardMode | null } };
  'inline:otp-state': { req: Record<string, never>; res: OtpPrompt };
  'inline:otp-fill': { req: { entryId: UUID }; res: { filled: boolean } };
  'inline:generate-fill': { req: { password: string }; res: { filled: boolean } };
  'inline:state': { req: Record<string, never>; res: InlineState };
  'inline:unlock': { req: { masterPassword: string }; res: InlineState };
  'inline:fill': { req: { entryId: UUID }; res: { filled: boolean; totp: string | null } };
  /** done: doldurma tamamlandı (çok adımlı girişte kart sonraki adımda yeniden çıkabilir). */
  'inline:close': { req: { forSite: boolean; done?: boolean }; res: null };

  // ---- "Kaydedilsin mi?" akışı ----
  /** Content script: form gönderilirken yakalanan kimlik bilgileri (yalnızca background alır). */
  'content:capture': { req: { username: string; password: string }; res: null };
  /** Content script: çok adımlı girişte şifre alanı belirdi; seçilen kaydın şifresi doldurulsun. */
  'content:followup': { req: Record<string, never>; res: { filled: boolean } };
  'inline:pending': { req: Record<string, never>; res: PendingSave | null };

  // ---- Passkey ----
  'content:webauthn': {
    req: { requestId: string; kind: 'create'; options: WebauthnCreateOptions } | { requestId: string; kind: 'get'; options: WebauthnGetOptions };
    res: WebauthnReply;
  };
  'content:webauthn-abort': { req: { requestId: string }; res: null };
  'inline:passkey-state': { req: Record<string, never>; res: PasskeyPrompt | null };
  'inline:passkey-respond': {
    /** create: entryId = existing entry to attach the passkey to, or 'new' for a new entry. */
    req: { action: 'approve' | 'fallback' | 'cancel'; credentialId?: string; masterPassword?: string; vaultId?: string; entryId?: string };
    res: { done: boolean };
  };
  'inline:save': {
    /** entryId: existing entry to update, or 'new' to save a new entry. */
    req: {
      action: 'save' | 'dismiss' | 'never';
      masterPassword?: string;
      edits?: { title?: string; username?: string; email?: string };
      vaultId?: string;
      entryId?: string;
    };
    res: { saved: boolean };
  };
}

export type CardMode = 'fill' | 'save' | 'passkey' | 'otp' | 'generate';

export interface OtpItem {
  readonly id: UUID;
  readonly title: string;
  readonly username: string;
  /** Kodu kart (izole eklenti iframe'i) kendisi hesaplar; sayfaya gitmez. */
  readonly totp: TotpConfig;
}

export interface OtpPrompt {
  readonly status: VaultStatus;
  readonly host: string;
  readonly items: OtpItem[];
}

// ---- Passkey (WebAuthn) ----

export interface WebauthnCreateOptions {
  readonly rp: { readonly id?: string; readonly name: string };
  readonly user: { readonly id: string; readonly name: string; readonly displayName: string };
  readonly challenge: string;
  readonly pubKeyCredParams: ReadonlyArray<{ readonly alg: number }>;
  readonly excludeCredentials: ReadonlyArray<{ readonly id: string }>;
}

export interface WebauthnGetOptions {
  readonly rpId?: string;
  readonly challenge: string;
  readonly allowCredentials: ReadonlyArray<{ readonly id: string }>;
  readonly mediation: string;
}

export type WebauthnReply =
  | { readonly status: 'ok'; readonly credential: Record<string, unknown> }
  | { readonly status: 'fallback' }
  | { readonly status: 'error'; readonly name: string; readonly message: string };

export interface PasskeyAccount {
  readonly credentialId: string;
  readonly userName: string;
  readonly title: string;
}

export interface PasskeyPrompt {
  readonly kind: 'create' | 'get';
  readonly status: VaultStatus;
  readonly rpId: string;
  readonly rpName: string;
  readonly origin: string;
  /** create: kaydedilecek kullanıcı adı */
  readonly userName: string;
  /** get: seçilebilecek passkey'ler (kasa açıksa) */
  readonly accounts: PasskeyAccount[];
  /** create: kaydedilebilecek açık kasalar ve önerilen hedef */
  readonly vaults: readonly VaultRef[];
  readonly vaultId: string;
  /** create: existing entries for this site the passkey can be attached to. */
  readonly candidates: readonly SaveCandidate[];
  /** create: the candidate whose username / e-mail matches the site's account name, if any. */
  readonly suggestedEntryId: string | null;
}

export interface PendingSave {
  readonly status: VaultStatus;
  readonly host: string;
  readonly url: string;
  readonly username: string;
  /** true: aynı kullanıcı adıyla kayıt var, şifre güncellenecek. */
  readonly update: boolean;
  /** Kaydedilebilecek açık kasalar ve önerilen hedef. */
  readonly vaults: readonly VaultRef[];
  readonly vaultId: string;
  /** Existing entries for this site the password can be saved to. */
  readonly candidates: readonly SaveCandidate[];
  /** The candidate whose username / e-mail matches what was typed, if any. */
  readonly suggestedEntryId: string | null;
}

/** QR seçimi sırasında popup kapanır; düzenleyicinin taslağı burada saklanıp geri yüklenir. */
export interface QrDraft {
  readonly entryId: UUID | null;
  readonly input: VaultEntryInput;
  readonly urlsText: string;
}

export interface QrResume {
  readonly draft: QrDraft;
  /** Okunan QR metni (genelde otpauth://…) */
  readonly text: string | null;
  readonly error: string | null;
}

export interface Bootstrap {
  /** Sayfada QR seçiminden dönülüyorsa düzenleyici bu taslakla açılır. */
  readonly resume: QrResume | null;
  readonly state: StateInfo;
  readonly entries: VaultEntry[];
  readonly trash: VaultEntry[];
  /** Aktif sekmeyle eşleşen kayıt id'leri (en iyi eşleşme önce). */
  readonly suggested: UUID[];
  readonly tab: { readonly id: number; readonly url: string } | null;
  /** Birden fazla kasa açıkken kayıt id → kasa id. */
  readonly entryVault?: Readonly<Record<string, string>>;
}

export interface InlineItem {
  readonly id: UUID;
  readonly title: string;
  readonly username: string;
  readonly hasTotp: boolean;
  /** Birden fazla kasa açıkken kaydın kasası (index: renk için cihazdaki sıra) */
  readonly vault?: { readonly id: string; readonly name: string; readonly index: number };
}

export interface InlineState {
  readonly status: VaultStatus;
  readonly host: string;
  readonly items: InlineItem[];
}

/** Hangi mesajı hangi bağlamın gönderebileceği (background'da zorlanır). */
export const CONTENT_ALLOWED: ReadonlySet<MessageType> = new Set<MessageType>([
  'inline:check',
  'content:capture',
  'content:followup',
  'content:webauthn',
  'content:webauthn-abort',
  'content:qr-region',
  'content:qr-cancel',
]);
export const INLINE_ALLOWED: ReadonlySet<MessageType> = new Set<MessageType>([
  'inline:state',
  'inline:unlock',
  'inline:fill',
  'inline:close',
  'inline:pending',
  'inline:save',
  'inline:passkey-state',
  'inline:passkey-respond',
  'inline:otp-state',
  'inline:otp-fill',
  'inline:generate-fill',
]);

export type MessageType = keyof MessageMap;

export type Request<K extends MessageType = MessageType> = K extends MessageType
  ? { readonly type: K; readonly payload: MessageMap[K]['req'] }
  : never;

export type Response<K extends MessageType> =
  | { readonly ok: true; readonly data: MessageMap[K]['res'] }
  | { readonly ok: false; readonly error: string; readonly code?: string };

import { t } from './i18n';

/** Popup tarafı istemci. */
export async function send<K extends MessageType>(type: K, payload: MessageMap[K]['req']): Promise<MessageMap[K]['res']> {
  const res = (await chrome.runtime.sendMessage({ type, payload })) as Response<K> | undefined;
  if (!res) throw new Error(t('errBackgroundNoResponse'));
  if (!res.ok) {
    const err = new Error(res.error);
    if (res.code) err.name = res.code;
    throw err;
  }
  return res.data;
}

// ---- Background → content script ----

export interface FillOtpCommand {
  readonly type: 'op:fill-otp';
  readonly code: string;
  readonly submit: boolean;
}

export interface FillCommand {
  readonly type: 'op:fill';
  readonly username: string;
  /** E-posta alanı olan sitelerde kullanılır (kayıtta varsa). */
  readonly email?: string;
  readonly password: string;
  /** Doldurduktan sonra "İleri/Giriş yap" düğmesine bas. */
  readonly submit?: boolean;
}

export interface InlineCloseCommand {
  readonly type: 'op:inline-close';
  readonly done?: boolean;
}

export interface InlineShowCommand {
  readonly type: 'op:inline-show';
  readonly mode: CardMode;
  /** passkey kaydı sağ üstte gösterilir (kullanma ortada) */
  readonly side?: 'right';
}

export interface FillNewPasswordCommand {
  readonly type: 'op:fill-new-password';
  readonly password: string;
}

export type ContentCommand = FillCommand | FillOtpCommand | FillNewPasswordCommand | InlineCloseCommand | InlineShowCommand;
