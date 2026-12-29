/**
 * Popup ↔ background tip güvenli mesaj protokolü.
 */

import type { SyncReport } from '@core/storage/github';
import type { StorageConfig, StorageKind, TotpConfig, UUID, VaultEntry, VaultEntryInput } from '@core/types';
import type { LastUsed } from '@core/usage';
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
  /** Doldurduktan sonra formu otomatik gönder (varsayılan: kapalı). */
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

/** What a detected form is for. */
export const FORM_KINDS = ['login', 'signup', 'change-password', 'reset-password', 'otp', 'username-step', 'passwordless', 'unknown'] as const;
export type FormKind = (typeof FORM_KINDS)[number];
/** Which kind of field the in-page menu was opened on. */
export type MenuField = 'login' | 'new' | 'otp';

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
  /** Several at once: to the trash, or for good when they are in the trash already. */
  deleteEntries: { req: { ids: UUID[]; permanent?: boolean }; res: null };
  restoreEntries: { req: { ids: UUID[] }; res: null };
  /** Merges duplicate entries of one vault into `keepId`; the others go to the trash. */
  mergeEntries: { req: { keepId: UUID; mergeIds: UUID[] }; res: VaultEntry };
  /** The popup copied this entry's password or 2FA code: remembered as its last use, on this device only. */
  entryUsed: { req: { id: UUID }; res: null };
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
  /** otp: sayfada 2FA kodu alanı var; newPassword: kayıt / yeni şifre alanı var; login: doldurulabilir giriş alanı var */
  'inline:check': { req: { otp?: boolean; newPassword?: boolean; login?: boolean }; res: { mode: CardMode | null } };
  /** Content script: may the Open Password icon be placed in this page's fields? */
  'content:policy': { req: Record<string, never>; res: { icon: boolean } };
  /** Same-origin subframe: show (or, with null, take back) a card in the tab's top frame. */
  'content:show': { req: { mode: 'fill' | 'otp' | 'generate' | 'menu' | null; field?: MenuField }; res: null };
  /** Card: save an entry for this site from the menu (entryId: update that account), then fill it. */
  'inline:create': { req: { username: string; password: string; entryId?: string }; res: { filled: boolean } };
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
  'content:capture': { req: { username: string; password: string; kind: FormKind; currentPassword?: string }; res: null };
  /** Content script: how the captured sign-in ended, judged from several page signals. */
  'content:outcome': { req: { verdict: 'success' | 'failure' }; res: null };
  /** A document finished loading: what it shows, so a sign-in sent by the previous one can be judged. */
  'content:arrived': { req: { form: FormKind | null; error: boolean; challenge: boolean }; res: { awaiting: FormKind | null } };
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

export type CardMode = 'fill' | 'save' | 'passkey' | 'otp' | 'generate' | 'menu';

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
  /** The saved domain this site imitates, if any. */
  readonly lookalike?: string;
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
  /** Connected to an existing vault whose entries have not come down yet. */
  readonly firstSync: boolean;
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
  /** Entry id → when it was last used on this device (epoch ms). */
  readonly lastUsed: LastUsed;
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
  /** Filling also presses the sign-in button (user setting). */
  readonly submits: boolean;
  /** The saved domain this site imitates, if any. */
  readonly lookalike?: string;
}

/** Hangi mesajı hangi bağlamın gönderebileceği (background'da zorlanır). */
export const CONTENT_ALLOWED: ReadonlySet<MessageType> = new Set<MessageType>([
  'inline:check',
  'content:policy',
  'content:show',
  'content:capture',
  'content:outcome',
  'content:arrived',
  'content:followup',
  'content:webauthn',
  'content:webauthn-abort',
  'content:qr-region',
  'content:qr-cancel',
]);
/** The part of CONTENT_ALLOWED a same-origin subframe may use; passkeys and QR stay in the top frame. */
export const SUBFRAME_ALLOWED: ReadonlySet<MessageType> = new Set<MessageType>([
  'inline:check',
  'content:policy',
  'content:show',
  'content:capture',
  'content:outcome',
  'content:arrived',
  'content:followup',
]);
export const INLINE_ALLOWED: ReadonlySet<MessageType> = new Set<MessageType>([
  'inline:state',
  'inline:unlock',
  'inline:fill',
  'inline:create',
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

//
// Commands that carry a secret name the origin they are meant for. The content script compares it
// with its own, so a page that navigated in the meantime receives nothing.

export interface FillOtpCommand {
  readonly type: 'op:fill-otp';
  readonly origin: string;
  readonly code: string;
  readonly submit: boolean;
}

/** Asks which values the page can take, so that only those are sent. */
export interface FillPlanCommand {
  readonly type: 'op:fill-plan';
  readonly origin: string;
}

export interface FillPlan {
  /** 'email': the field explicitly asks for an e-mail address. */
  readonly username: 'username' | 'email' | null;
  readonly password: boolean;
  /** Names of the other empty fields in the form, for the entry's custom fields. */
  readonly custom: ReadonlyArray<readonly string[]>;
}

export interface FillCommand {
  readonly type: 'op:fill';
  readonly origin: string;
  readonly username: string;
  readonly password: string;
  /** The password step comes later: watch for it and ask for the follow-up. */
  readonly awaitPassword?: boolean;
  /** Custom field values by their index in the plan. */
  readonly custom?: ReadonlyArray<{ readonly index: number; readonly value: string }>;
  /** Doldurduktan sonra "İleri/Giriş yap" düğmesine bas. */
  readonly submit?: boolean;
  /** The user just picked this account, so what they typed before may be replaced. */
  readonly overwrite?: boolean;
}

export interface FillResult {
  readonly filled: boolean;
  readonly password: boolean;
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
  /** The fields are in a same-origin subframe. */
  readonly remote?: boolean;
  readonly field?: MenuField;
}

/** The subframe's fields are gone: take its card down. */
export interface InlineHideCommand {
  readonly type: 'op:inline-hide';
}

/** Is our card really on screen, unmodified by the page? Asked right before a click on it is obeyed. */
export interface InlineVerifyCommand {
  readonly type: 'op:inline-verify';
}

export interface FillNewPasswordCommand {
  readonly type: 'op:fill-new-password';
  readonly origin: string;
  readonly password: string;
  /** Account name for the same sign-up form, when it has an empty field for it. */
  readonly username?: string;
}

/** The vault was locked: drop everything that came from it. */
export interface LockedCommand {
  readonly type: 'op:locked';
}

export type ContentCommand =
  | FillPlanCommand
  | FillCommand
  | FillOtpCommand
  | FillNewPasswordCommand
  | InlineCloseCommand
  | InlineShowCommand
  | InlineHideCommand
  | InlineVerifyCommand
  | LockedCommand;
