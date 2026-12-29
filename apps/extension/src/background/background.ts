/**
 * Background Service Worker (MV3).
 *
 * Sorumluluklar:
 *  - Kasanın kilit durumunu yönetmek (tek doğruluk kaynağı)
 *  - Hareketsizlikte otomatik kilit (chrome.alarms)
 *  - Periyodik ve değişiklik sonrası GitHub senkronizasyonu
 *  - Popup mesajlarını işlemek, autofill için content script enjekte etmek
 *
 * Bellek modeli:
 *  - chrome.storage.local   → şifreli kayıtlar (.enc), meta, ŞİFRELİ GitHub config
 *  - chrome.storage.session → yalnızca oturum anahtarı (RAM; tarayıcı kapanınca silinir)
 *  - SW belleği             → çözülmüş Vault nesnesi (SW uykuya geçince kaybolur,
 *                              oturum anahtarıyla KDF tekrarlanmadan geri yüklenir)
 */

import { checkVerifier, decryptJson, deriveKeyFromParams, encryptJson, exportRawKey, importRawKey, CryptoError } from '@core/crypto';
import { EncryptedCache, type KeyValueStore } from '@core/storage/adapter';
import { GitHubError } from '@core/storage/github';
import { StorageError, createBackend, normalizeStorageConfig, storageLabel, storageOrigin } from '@core/storage';
import type { Base64, EncryptedFile, GitHubConfig, PasskeyCredential, StorageConfig, StorageKind, UUID, VaultEntry, VaultMeta } from '@core/types';
import { parseHost, registrableDomain, stripWww, type UrlMatchMode } from '@core/url';
import { cameDown, type SyncReport } from '@core/storage/sync';
import { Vault, VaultNotFoundError, WrongPasswordError, emptyEntryInput, entryMatch } from '@core/vault';
import { attachPasskey, attachPassword, passkeyCandidates, passwordCandidates, signsInAs, type OwnedEntry } from '../shared/accounts';
import { moveUse, rememberUse, type LastUsed } from '@core/usage';
import { imitatedDomain, rankMatches, valuesFor } from './credential-matcher';
import { LoginFlowManager } from './login-flow';
import { verifySender, type Ctx } from './sender';
import { SavePromptManager, type Pending, type Sender } from './save-prompt';
import { BADGE_COLOR, BADGE_TEXT_COLOR, badgeCount, badgeText } from '../shared/badge';
import { parsePayload } from '../shared/message-schema';
import { isSecurePage, originOf } from '../shared/security-policy';
import { ChromeLocalStore, ChromeSessionStore } from '../shared/chromeStore';
import { LANG_KEY, initI18n, t } from '../shared/i18n';
import { generateTotp } from '@core/totp';
import { createPasskey, getAssertion, isValidRpId } from '@core/passkey';
import {
  DEFAULT_PREFS,
  type CardMode,
  type ContentCommand,
  type ExtensionPrefs,
  type FillCommand,
  type FillPlan,
  type FillResult,
  type InlineItem,
  type InlineState,
  type OtpItem,
  type OtpPrompt,
  type MessageMap,
  type MessageType,
  type PasskeyAccount,
  type PasskeyPrompt,
  type PendingSave,
  type QrDraft,
  type QrResume,
  type ThemePreference,
  type WebauthnCreateOptions,
  type WebauthnGetOptions,
  type WebauthnReply,
  type Request,
  type Response,
  type StateInfo,
  type VaultRef,
} from '../shared/messages';
import { createLinkCode } from '@core/link';
import { captureSiteIcons } from './site-icons';
import contentScriptPath from '../content/content.ts?script';
import qrPickerPath from '../content/qr-picker.ts?script';
import { bitmapFromDataUrl, decodeQr } from '../shared/qr';

// ---------------------------------------------------------------------------
// Durum
// ---------------------------------------------------------------------------

const local = new ChromeLocalStore();
const session = new ChromeSessionStore();

// ---------------------------------------------------------------------------
// Çoklu kasa: her kasanın ayarları ve şifreli önbelleği kendi önekiyle saklanır.
// İlk (eski) kasa öneksizdir; böylece mevcut kurulumlar olduğu gibi çalışır.
// ---------------------------------------------------------------------------

const DEFAULT_VAULT_ID = 'default';
const VAULTS_KEY = 'vaults:list';
const ACTIVE_VAULT_KEY = 'vaults:active';

class PrefixedStore implements KeyValueStore {
  constructor(private readonly prefix: string) {}
  get<T>(key: string): Promise<T | undefined> {
    return local.get<T>(this.prefix + key);
  }
  set<T>(key: string, value: T): Promise<void> {
    return local.set(this.prefix + key, value);
  }
  remove(key: string): Promise<void> {
    return local.remove(this.prefix + key);
  }
  async keys(prefix = ''): Promise<string[]> {
    return (await local.keys(this.prefix + prefix)).map((k) => k.slice(this.prefix.length));
  }
}

const vaultPrefix = (id: string): string => (id === DEFAULT_VAULT_ID ? '' : `v:${id}:`);

let activeVaultId = DEFAULT_VAULT_ID;
let vlocal: KeyValueStore = new PrefixedStore('');
let cache = new EncryptedCache(vlocal);
const vaultsReady = (async () => {
  activeVaultId = (await local.get<string>(ACTIVE_VAULT_KEY)) ?? DEFAULT_VAULT_ID;
  vlocal = new PrefixedStore(vaultPrefix(activeVaultId));
  cache = new EncryptedCache(vlocal);
})();

async function vaultRefs(): Promise<VaultRef[]> {
  const list = (await local.get<VaultRef[]>(VAULTS_KEY)) ?? [];
  if (!list.some((v) => v.id === DEFAULT_VAULT_ID)) list.unshift({ id: DEFAULT_VAULT_ID, name: t('vaultDefaultName') });
  return list;
}

const sessKey = (id: string): string => (id === DEFAULT_VAULT_ID ? 'session:key' : `session:key:${id}`);

/** Etkin olmayan ama açık tutulan kasalar ("tüm kasalar açık kalsın" tercihi). */
const others = new Map<string, Vault>();

async function switchVault(id: string): Promise<void> {
  if (!(await vaultRefs()).some((v) => v.id === id)) throw new Error(t('errEntryNotFound'));
  if ((await getPrefs()).keepVaultsUnlocked) {
    // Geçerli kasayı kilitlemeden kenara al; hedef zaten açıksa doğrudan etkinleştir.
    if (vault) others.set(activeVaultId, vault);
    vault = others.get(id) ?? null;
    others.delete(id);
    await chrome.alarms.clear(ALARM_SYNC);
  } else {
    await lock();
  }
  activeVaultId = id;
  await local.set(ACTIVE_VAULT_KEY, id);
  vlocal = new PrefixedStore(vaultPrefix(id));
  cache = new EncryptedCache(vlocal);
  if (vault) {
    await touch();
    if ((await vlocal.get<StorageKind>(K.storageKind)) !== 'local') {
      await chrome.alarms.create(ALARM_SYNC, { periodInMinutes: SYNC_PERIOD_MIN });
    }
  }
}

/** Oturumda anahtarı duran (etkin olmayan) bir kasayı bellekte açar. */
async function restoreVault(id: string): Promise<Vault | null> {
  const store = new PrefixedStore(vaultPrefix(id));
  let raw = await session.get<string>(sessKey(id));
  if (!raw && (await autoLockMinutes()) <= 0) {
    raw = await store.get<string>(K.persistedKey);
    if (raw) await session.set(sessKey(id), raw);
  }
  if (!raw) return null;
  const c = new EncryptedCache(store);
  const meta = await c.getMeta();
  if (!meta) return null;
  try {
    const key = await importRawKey(raw as Base64);
    const cfg = await readStorageConfig(key, store);
    return cfg ? await Vault.fromKey(key, meta, createBackend(cfg), c) : null;
  } catch {
    await session.remove(sessKey(id));
    return null;
  }
}

/**
 * Doldurma/eşleştirme için açık kasalar: etkin kasa ve (tercih açıksa) açık
 * tutulan diğerleri. Kayıt kimlikleri UUID olduğundan kasalar arasında çakışmaz.
 */
async function openVaults(): Promise<Vault[]> {
  return (await openVaultPairs()).map((x) => x.v);
}

async function openVaultPairs(): Promise<Array<{ id: string; name: string; v: Vault }>> {
  const refs = await vaultRefs();
  const nameOf = (id: string): string => refs.find((r) => r.id === id)?.name ?? id;
  const active = await getVault();
  const list = active ? [{ id: activeVaultId, name: nameOf(activeVaultId), v: active }] : [];
  if (!(await getPrefs()).keepVaultsUnlocked) return list;
  for (const r of refs) {
    if (r.id === activeVaultId || list.some((x) => x.id === r.id)) continue;
    let v = others.get(r.id);
    if (!v) {
      v = (await restoreVault(r.id)) ?? undefined;
      if (v) others.set(r.id, v);
    }
    if (v) list.push({ id: r.id, name: r.name, v });
  }
  // Cihazdaki sırayla (renkler her yerde aynı kalsın)
  return list.sort((a, b) => refs.findIndex((r) => r.id === a.id) - refs.findIndex((r) => r.id === b.id));
}

/** Kaydın (çöp kutusu dahil) bulunduğu açık kasa; yoksa etkin kasa. */
async function ownerOf(id: UUID): Promise<Vault> {
  for (const v of await openVaults()) {
    if (v.get(id) || v.listTrash().some((e) => e.id === id)) return v;
  }
  return requireVault();
}

/** Runs one change on several entries, each in its own vault; syncs once, also when one of them fails. */
async function changeEntries(ids: readonly UUID[], change: (v: Vault, id: UUID) => Promise<unknown>): Promise<void> {
  await requireVault();
  const touched = new Set<Vault>();
  try {
    for (const id of new Set(ids)) {
      const v = await ownerOf(id);
      await change(v, id);
      touched.add(v);
    }
  } finally {
    for (const v of touched) void refreshPasskeyIndex(v);
    if (touched.size > 0) void backgroundSync();
  }
}

interface ReadView {
  matchForUrl: Vault['matchForUrl'];
  get: Vault['get'];
  list: Vault['list'];
}

/** Tüm açık kasalar üzerinde salt-okunur birleşik görünüm (hiçbiri açık değilse null). */
async function readView(): Promise<ReadView | null> {
  const vs = await openVaults();
  if (vs.length === 0) return null;
  if (vs.length === 1) return vs[0]!;
  return {
    matchForUrl: (url, mode) => vs.flatMap((v) => v.matchForUrl(url, mode)),
    get: (id) => {
      for (const v of vs) {
        const e = v.get(id);
        if (e) return e;
      }
      return undefined;
    },
    list: () => vs.flatMap((v) => v.list()),
  } as ReadView;
}

async function addVault(name: string): Promise<void> {
  const list = await vaultRefs();
  const id = crypto.randomUUID().slice(0, 8);
  const clean = name.trim().slice(0, 40) || `${t('vaultDefaultName')} ${list.length + 1}`;
  await local.set(VAULTS_KEY, [...list, { id, name: clean }]);
  await switchVault(id);
}

async function removeVault(id: string): Promise<void> {
  const list = await vaultRefs();
  // İlk kasa öneksiz saklandığı için kaldırılamaz (cihazı sıfırlama ile temizlenir).
  if (id === DEFAULT_VAULT_ID) throw new Error(t('errVaultDefaultRemove'));
  const rest = list.filter((v) => v.id !== id);
  if (rest.length === list.length) return;
  // Yalnızca bu cihazdaki ayar ve önbellek silinir; uzak depodaki veri kalır.
  if (id === activeVaultId) await switchVault(rest[0]?.id ?? DEFAULT_VAULT_ID);
  others.get(id)?.lock();
  others.delete(id);
  await session.remove(sessKey(id));
  const store = new PrefixedStore(vaultPrefix(id));
  for (const k of await store.keys()) await store.remove(k);
  await local.set(VAULTS_KEY, rest);
}

const K = {
  storageCfg: 'cfg:storage', // EncryptedFile<StorageConfig> (token/şifre kasa anahtarıyla şifreli)
  githubCfg: 'cfg:github', // eski sürüm: EncryptedFile<GitHubConfig>
  repo: 'cfg:repo', // depolama etiketi, görüntüleme için (gizli değil)
  storageKind: 'cfg:storageKind',
  desktopUrl: 'cfg:desktopUrl',
  desktopToken: 'cfg:desktopToken',
  autoLock: 'cfg:autoLockMinutes',
  clipboardClear: 'cfg:clipboardClearSeconds',
  theme: 'cfg:theme',
  lastSync: 'cfg:lastSync',
  firstSync: 'cfg:firstSync', // true until an existing vault has come down for the first time
  autoSubmit: 'cfg:autoSubmit',
  lastUsed: 'cfg:lastUsed', // entry id → time of the last use (no names, no sites)
  prefs: 'cfg:prefs',
  persistedKey: 'cfg:persistedKey',
  sessionKey: 'session:key',
} as const;

const ALARM_LOCK = 'op:autolock';
const ALARM_SYNC = 'op:sync';
/** Drops expired temporary credentials from session memory. */
const ALARM_PURGE = 'op:purge';
const DEFAULT_AUTOLOCK_MIN = 5;
const DEFAULT_CLIPBOARD_CLEAR_SEC = 30;
const SYNC_PERIOD_MIN = 0.5; // Retry and pull remote changes at Chrome's minimum alarm interval.

let vault: Vault | null = null;
let restoring: Promise<Vault | null> | null = null;

// Seçili arayüz dili (hata mesajları için); ayar değişince yeniden yükle
void initI18n();
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && LANG_KEY in changes) void initI18n();
});

// Oturum deposunu content script'lere kapat (varsayılan, ama açıkça belirt).
void chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

// ---------------------------------------------------------------------------
// Kasa yaşam döngüsü
// ---------------------------------------------------------------------------

async function autoLockMinutes(): Promise<number> {
  return (await local.get<number>(K.autoLock)) ?? DEFAULT_AUTOLOCK_MIN;
}

async function clipboardClearSeconds(): Promise<number> {
  return (await local.get<number>(K.clipboardClear)) ?? DEFAULT_CLIPBOARD_CLEAR_SEC;
}

async function pingDesktop(url: string | undefined): Promise<boolean | null> {
  if (!url) return null;
  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(500),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function getPrefs(): Promise<ExtensionPrefs> {
  return { ...DEFAULT_PREFS, ...(await local.get<Partial<ExtensionPrefs>>(K.prefs)) };
}

/** Default reach of a saved login (entries can override it): exact host, or the whole domain. */
async function matchMode(): Promise<UrlMatchMode> {
  return (await getPrefs()).matchWholeDomain ? 'domain' : 'host';
}

/** Live entries of every open vault, with the vault each belongs to. */
async function ownedEntries(): Promise<OwnedEntry[]> {
  return (await openVaultPairs()).flatMap(({ id, v }) => v.list().map((entry) => ({ entry, vaultId: id })));
}

async function isPausedHost(url: string): Promise<boolean> {
  const host = new URL(url).hostname;
  if (dismissedHosts.has(host)) return true;
  const list = (await local.get<string[]>(NEVER_SAVE)) ?? [];
  return list.includes(host);
}

async function state(): Promise<StateInfo> {
  const [meta, repo, lastSync, minutes, clipClear, v, autoSubmit, storageKind, desktopUrl, theme, neverSave, prefs] = await Promise.all([
    cache.getMeta(),
    vlocal.get<string>(K.repo),
    vlocal.get<string>(K.lastSync),
    autoLockMinutes(),
    clipboardClearSeconds(),
    getVault(),
    autoSubmitEnabled(),
    vlocal.get<StorageKind>(K.storageKind),
    vlocal.get<string>(K.desktopUrl),
    local.get<ThemePreference>(K.theme),
    local.get<string[]>(NEVER_SAVE),
    getPrefs(),
  ]);
  const opened = v ? await openVaultPairs() : [];
  const vaults = await Promise.all(
    (await vaultRefs()).map(async (r) => {
      const store = new PrefixedStore(vaultPrefix(r.id));
      const o = opened.find((x) => x.id === r.id)?.v ?? (r.id === activeVaultId ? v : others.get(r.id)) ?? null;
      return {
        ...r,
        label: (await store.get<string>(K.repo)) ?? null,
        initialized: !!(await new EncryptedCache(store).getMeta()),
        open: !!o,
        count: o ? o.list().length : null,
      };
    }),
  );
  const kind = storageKind ?? (meta ? 'github' : null);
  const desktopOnline = kind === 'desktop' ? await pingDesktop(desktopUrl ?? 'http://127.0.0.1:43110') : null;
  return {
    status: !meta ? 'uninitialized' : v ? 'unlocked' : 'locked',
    repo: repo ?? null,
    lastSync: lastSync ?? null,
    autoLockMinutes: minutes,
    clipboardClearSeconds: clipClear,
    autoSubmit,
    storageKind: kind,
    desktopOnline,
    theme: theme ?? 'system',
    neverSaveHosts: neverSave ?? [],
    prefs,
    vaults,
    activeVault: activeVaultId,
  };
}

/** Şifreli depolama ayarını okur (eski GitHub-only ayarı da tanır). */
async function readStorageConfig(key: CryptoKey, store: KeyValueStore = vlocal): Promise<StorageConfig | null> {
  const enc = (await store.get<EncryptedFile>(K.storageCfg)) ?? (await store.get<EncryptedFile>(K.githubCfg));
  if (!enc) return null;
  return normalizeStorageConfig(await decryptJson<StorageConfig | GitHubConfig>(key, enc));
}

async function autoSubmitEnabled(): Promise<boolean> {
  // Off unless the user turns it on: a form is only sent by the person in front of it
  return (await local.get<boolean>(K.autoSubmit)) ?? false;
}

/** Masaüstü uygulaması açıksa ve kasa kilidi açık ise eşleştirilmiş uzantı oturumunu otomatik açar. */
async function tryUnlockFromDesktop(meta: VaultMeta): Promise<Vault | null> {
  const kind = await vlocal.get<StorageKind>(K.storageKind);
  if (kind !== 'desktop') return null;
  const url = ((await vlocal.get<string>(K.desktopUrl)) ?? 'http://127.0.0.1:43110').replace(/\/+$/, '');
  const tok = (await vlocal.get<string>(K.desktopToken)) ?? '';
  if (!tok) return null;
  try {
    const res = await fetch(`${url}/vault/session`, {
      headers: { Authorization: `Bearer ${tok}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(600),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { unlocked?: boolean; key?: string };
    if (!data.unlocked || !data.key) return null;
    const key = await importRawKey(data.key as Base64);
    const cfg = await readStorageConfig(key);
    if (!cfg) return null;
    const v = await Vault.fromKey(key, meta, createBackend(cfg), cache);
    await session.set(sessKey(activeVaultId), data.key);
    if ((await autoLockMinutes()) <= 0) await vlocal.set(K.persistedKey, data.key);
    await touch();
    return v;
  } catch {
    return null;
  }
}

/** Bellekteki kasayı döndürür; SW yeniden başladıysa oturum anahtarından geri yükler. */
async function getVault(): Promise<Vault | null> {
  if (vault) return vault;
  await vaultsReady;
  restoring ??= (async () => {
    try {
      let raw = await session.get<string>(sessKey(activeVaultId));
      if (!raw && (await autoLockMinutes()) <= 0) {
        raw = await vlocal.get<string>(K.persistedKey);
        if (raw) await session.set(sessKey(activeVaultId), raw);
      }
      const meta = await cache.getMeta();
      if (!meta) return null;
      if (!raw) {
        vault = await tryUnlockFromDesktop(meta);
        return vault;
      }
      const key = await importRawKey(raw as Base64);
      const cfg = await readStorageConfig(key);
      if (!cfg) return null;
      vault = await Vault.fromKey(key, meta, createBackend(cfg), cache);
      return vault;
    } catch {
      await lock(); // bozuk oturum → güvenli tarafta kal
      return null;
    } finally {
      restoring = null;
    }
  })();
  return restoring;
}

/** Herhangi bir kasa açıksa (doldurma için) etkinlik sayacını yeniler; yoksa LOCKED. */
async function requireAnyVault(): Promise<void> {
  if ((await openVaults()).length === 0) throw Object.assign(new Error('Kasa kilitli.'), { name: 'LOCKED' });
  await touch();
}

async function requireVault(): Promise<Vault> {
  const v = await getVault();
  if (!v) throw Object.assign(new Error('Kasa kilitli.'), { name: 'LOCKED' });
  await touch();
  return v;
}

/** Anahtarı (extractable) türetir, oturuma yazar ve kasayı açar. */
async function openSession(key: CryptoKey, cfg: StorageConfig): Promise<void> {
  const meta = await cache.getMeta();
  if (!meta) throw new VaultNotFoundError();
  const raw = await exportRawKey(key);
  await session.set(sessKey(activeVaultId), raw);
  if ((await autoLockMinutes()) <= 0) await vlocal.set(K.persistedKey, raw);
  else await vlocal.remove(K.persistedKey);
  // Oturumda tutulan ham anahtar dışında, bellekte non-extractable kopya kullan.
  const safeKey = await importRawKey(raw);
  vault = await Vault.fromKey(safeKey, meta, createBackend(cfg), cache);
  await touch();
  if (cfg.kind === 'desktop') {
    await vlocal.set(K.desktopUrl, cfg.url);
    await vlocal.set(K.desktopToken, cfg.token ?? '');
  }
  void refreshPasskeyIndex(vault);
  scheduleBadgeRefresh();
  if (cfg.kind !== 'local') {
    await chrome.alarms.create(ALARM_SYNC, { periodInMinutes: SYNC_PERIOD_MIN });
    void backgroundSync();
  }
}

async function setup(p: MessageMap['setup']['req']): Promise<StateInfo> {
  const cfg = trimStorageConfig(p.storage);
  if (p.masterPassword.length < 12) throw new Error(t('errMasterPwMin'));
  if (cfg.kind === 'local' && !p.createNew) throw new Error(t('errLocalOnlyNew'));

  const backend = createBackend(cfg); // yapılandırmayı da doğrular
  const origin = storageOrigin(cfg);
  if (origin && !(await chrome.permissions.contains({ origins: [`${origin}/*`] }))) {
    throw new Error(t('storageOriginDenied', new URL(origin).hostname));
  }
  if (backend) {
    const access = await backend.checkAccess();
    if (!access.canWrite) throw new Error(t('errNoWriteAccess'));
  }

  await lock();
  if (p.createNew) {
    const v = await Vault.create(p.masterPassword, backend, cache, { extractable: true });
    v.lock();
  } else if (!(await Vault.loadMeta(backend, cache))) {
    throw new Error(t('errNoVaultHere'));
  }

  const meta = await cache.getMeta();
  if (!meta) throw new VaultNotFoundError();
  const key = await deriveKeyFromParams(p.masterPassword, meta.kdf, true);
  // Doğrulama: yanlış şifre ise Vault.fromKey hata verir; ayarı kaydetmeden önce kontrol et.
  await Vault.fromKey(key, meta, backend, cache).then((v) => v.lock());

  await vlocal.set(K.storageCfg, await encryptJson(key, meta.kdf.salt, cfg));
  await vlocal.remove(K.githubCfg);
  await vlocal.set(K.repo, storageLabel(cfg));
  await vlocal.set(K.storageKind, cfg.kind);
  if (p.createNew) await vlocal.remove(K.firstSync);
  else await vlocal.set(K.firstSync, true);
  if (cfg.kind === 'desktop') {
    await vlocal.set(K.desktopUrl, cfg.url);
    await vlocal.set(K.desktopToken, cfg.token ?? '');
  } else {
    await vlocal.remove(K.desktopUrl);
    await vlocal.remove(K.desktopToken);
  }
  await openSession(key, cfg);
  return state();
}

function trimStorageConfig(c: StorageConfig): StorageConfig {
  switch (c.kind) {
    case 'local':
      return { kind: 'local' };
    case 'github':
      return { kind: 'github', repo: c.repo.trim(), token: c.token.trim(), branch: c.branch.trim() || 'main' };
    case 'gitlab':
      return {
        kind: 'gitlab',
        baseUrl: (c.baseUrl.trim() || 'https://gitlab.com').replace(/\/+$/, ''),
        project: c.project.trim(),
        token: c.token.trim(),
        branch: c.branch.trim() || 'main',
      };
    case 'webdav':
      return { kind: 'webdav', url: c.url.trim(), username: c.username.trim(), password: c.password };
    case 'desktop':
      return { kind: 'desktop', url: (c.url.trim() || 'http://127.0.0.1:43110').replace(/\/+$/, ''), token: c.token.trim() };
  }
}

/** Sayfadaki 2FA kodu alanı için: bu siteye ait, TOTP'si olan kayıtlar. */
async function otpPrompt(tabUrl: string): Promise<OtpPrompt> {
  const host = new URL(tabUrl).hostname;
  const st = await state();
  const v = await readView();
  const mode = await matchMode();
  const items: OtpItem[] = v
    ? v
        .matchForUrl(tabUrl, mode)
        .filter((m) => m.entry.totp)
        .map(({ entry }) => ({ id: entry.id, title: entry.title, username: entry.username, totp: entry.totp! }))
    : [];
  return { status: v ? 'unlocked' : st.status, host, items };
}

async function unlock(masterPassword: string): Promise<StateInfo> {
  const meta = await cache.getMeta();
  if (!meta) throw new VaultNotFoundError();
  const key = await deriveKeyFromParams(masterPassword, meta.kdf, true);
  let cfg: StorageConfig | null;
  try {
    cfg = await readStorageConfig(key);
  } catch (e) {
    if (e instanceof CryptoError && e.code === 'DECRYPT_FAILED') throw new WrongPasswordError();
    throw e;
  }
  if (!cfg) throw new VaultNotFoundError();
  await openSession(key, cfg);
  return state();
}

async function lock(): Promise<void> {
  vault?.lock();
  vault = null;
  for (const v of others.values()) v.lock();
  others.clear();
  await session.clear();
  for (const r of await vaultRefs()) await new PrefixedStore(vaultPrefix(r.id)).remove(K.persistedKey);
  await chrome.alarms.clear(ALARM_LOCK);
  await chrome.alarms.clear(ALARM_SYNC);
  await chrome.alarms.clear(ALARM_PURGE);
  scheduleBadgeRefresh();
  void tellPagesLocked();
}

/** Pages forget what they still hold from the vault: open cards and multi-step sign-ins. */
async function tellPagesLocked(): Promise<void> {
  const tabs = await chrome.tabs.query({}).catch(() => []);
  for (const { id } of tabs) {
    if (id !== undefined) void chrome.tabs.sendMessage(id, { type: 'op:locked' } satisfies ContentCommand).catch(() => undefined);
  }
}

/** Hareketsizlik sayacını sıfırlar (0 ise otomatik kilitleme kapalıdır). */
async function touch(): Promise<void> {
  const minutes = await autoLockMinutes();
  if (minutes <= 0) {
    await chrome.alarms.clear(ALARM_LOCK);
    return;
  }
  await chrome.alarms.create(ALARM_LOCK, { delayInMinutes: Math.max(0.5, minutes) });
}

/** Syncs the active vault and notes that it did. */
async function syncActive(v: Vault): Promise<SyncReport> {
  const store = vlocal; // another vault may be active by the time it is done
  const r = await v.sync();
  await store.set(K.lastSync, new Date().toISOString());
  if (cameDown(r)) await store.remove(K.firstSync);
  return r;
}

async function backgroundSync(): Promise<void> {
  const icons = (await getPrefs()).showFavicons;
  for (const o of others.values()) void (icons ? captureSiteIcons(o) : Promise.resolve()).then(() => o.sync()).catch(() => undefined);
  const v = await getVault();
  if (!v) return;
  try {
    if (icons) await captureSiteIcons(v); // goes up with this sync
    await syncActive(v);
    void refreshPasskeyIndex(v); // başka cihazdan gelen kayıtlar
    scheduleBadgeRefresh();
  } catch (e) {
    // Çevrimdışı: önbellekle çalışmaya devam; sonraki alarmda tekrar denenir.
    const isNetwork = (e instanceof GitHubError || e instanceof StorageError) && e.code === 'NETWORK';
    if (!isNetwork) console.warn('[open-password] sync:', (e as Error).message);
  }
}

// ---------------------------------------------------------------------------
// Toolbar badge: number of entries for the tab ("For this site" in the popup)
// ---------------------------------------------------------------------------

/** Sets one tab's badge. Locked vaults and non-http(s) pages get no badge. */
async function updateBadge(tabId: number, url: string | undefined): Promise<void> {
  // The QR picker's "QR" badge (global) stays visible while it waits
  if (await session.get(QR_DRAFT)) return;
  const text = badgeText(badgeCount(url, await readView(), await matchMode()));
  try {
    await chrome.action.setBadgeText({ tabId, text });
    if (text) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: BADGE_COLOR });
      await chrome.action.setBadgeTextColor({ tabId, color: BADGE_TEXT_COLOR });
    }
  } catch {
    // Tab closed meanwhile
  }
}

async function refreshBadges(): Promise<void> {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) if (tab.id !== undefined) await updateBadge(tab.id, tab.url);
}

let badgeTimer: ReturnType<typeof setTimeout> | undefined;
/** After unlock, lock, sync or an edit: recount every tab once things settle. */
function scheduleBadgeRefresh(): void {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => void refreshBadges().catch(() => undefined), 300);
}

// ---------------------------------------------------------------------------
// Autofill
// ---------------------------------------------------------------------------

/** One document of a tab: the top frame, or a same-origin subframe that reported its fields. */
type Target = { readonly frameId: number } | { readonly documentId: string };
const TOP: Target = { frameId: 0 };

/** The subframe whose card the top frame shows. The document id changes on every navigation. */
interface FrameTarget {
  readonly documentId: string;
  readonly origin: string;
}
const frameKey = (tabId: number): string => `frame:${tabId}`;

const flows = new LoginFlowManager(session);
const prompts = new SavePromptManager(session);

async function schedulePurge(): Promise<void> {
  await chrome.alarms.create(ALARM_PURGE, { periodInMinutes: 1 });
}

async function purgeTemporary(): Promise<void> {
  if ((await flows.purge()) + (await prompts.purge()) === 0) await chrome.alarms.clear(ALARM_PURGE);
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sekmenin üst çerçevesine komut gönderir. Content script henüz yoksa
 * (ör. eklenti kurulmadan önce açılmış sekme) activeTab ile enjekte edip tekrar dener.
 */
async function sendToTop<T>(tabId: number, cmd: ContentCommand): Promise<T | undefined> {
  try {
    return (await chrome.tabs.sendMessage(tabId, cmd, TOP)) as T | undefined;
  } catch {
    await chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: [contentScriptPath] });
    // The injected file loads the script itself asynchronously: give it a moment to start listening
    for (let attempt = 0; ; attempt++) {
      try {
        return (await chrome.tabs.sendMessage(tabId, cmd, TOP)) as T | undefined;
      } catch (e) {
        if (attempt >= 10) throw e;
        await pause(50);
      }
    }
  }
}

async function sendTo<T>(tabId: number, target: Target, cmd: ContentCommand): Promise<T | undefined> {
  if ('frameId' in target && target.frameId === 0) return sendToTop<T>(tabId, cmd);
  return (await chrome.tabs.sendMessage(tabId, cmd, target)) as T | undefined;
}

async function frameTarget(tabId: number): Promise<Target | null> {
  const f = await session.get<FrameTarget>(frameKey(tabId));
  return f ? { documentId: f.documentId } : null;
}

/**
 * Where a click on the in-page card should act. Refused when the card is not really on screen: a
 * page that hides or covers it could otherwise collect the user's clicks.
 */
async function cardTarget(tabId: number): Promise<Target> {
  const seen = (await chrome.tabs.sendMessage(tabId, { type: 'op:inline-verify' } satisfies ContentCommand, TOP).catch(() => null)) as { ok?: boolean; remote?: boolean } | null;
  const target = seen?.ok === true ? (seen.remote ? await frameTarget(tabId) : TOP) : null;
  if (!target) throw new Error(t('errPageNotAutofillable'));
  return target;
}

/** What the page can take; null when it moved to another origin or did not answer. */
async function fillPlan(tabId: number, target: Target, origin: string): Promise<FillPlan | null> {
  const plan = await sendTo<Partial<FillPlan>>(tabId, target, { type: 'op:fill-plan', origin });
  return plan && Array.isArray(plan.custom) ? (plan as FillPlan) : null;
}

interface AutofillOptions {
  /**
   * Mesajı gönderen çerçevenin sekme adresi (tarayıcının verdiği sender.tab.url). Sayfa içi karttan
   * gelen isteklerde chrome.tabs.get adresi döndürmez ("tabs" izni yok).
   */
  readonly url?: string;
  /** Default: the top frame, or the subframe that has the fields. */
  readonly target?: Target;
  /** The second step of a sign-in the user started: only the password, and nothing typed is replaced. */
  readonly followUp?: boolean;
}

const usage = async (): Promise<LastUsed> => (await local.get<LastUsed>(K.lastUsed)) ?? {};
let usageWrites: Promise<unknown> = Promise.resolve();
/** Changes the use times one after another, so that two uses at once are both kept. */
function updateUsage(change: (now: LastUsed) => LastUsed): Promise<void> {
  const next = usageWrites.then(async () => local.set(K.lastUsed, change(await usage())));
  usageWrites = next.catch(() => undefined);
  return next;
}
const markUsed = (id: UUID): Promise<void> => updateUsage((u) => rememberUse(u, id, Date.now()));

async function autofill(tabId: number, entryId: UUID, { url: knownUrl, target, followUp = false }: AutofillOptions = {}): Promise<{ filled: boolean }> {
  await requireAnyVault();
  const entry = (await readView())?.get(entryId);
  if (!entry) throw new Error(t('errEntryNotFound'));

  // Popup akışında activeTab sayesinde chrome.tabs.get adresi döndürür.
  const url = knownUrl ?? (await chrome.tabs.get(tabId)).url;
  if (!url) throw new Error(t('errTabUrlReadFailed'));
  // Phishing koruması: yalnızca kaydın URL'leriyle eşleşen sayfaya doldur (kaydın eşleşme kapsamıyla).
  if (entryMatch(entry, url, await matchMode()) === 'none') throw new Error(t('errEntrySiteMismatch'));
  if (!isSecurePage(url)) throw new Error(t('errHttpsOnlyAutofill'));
  const origin = originOf(url)!;

  // Ask first which values the page has fields for, so that nothing else leaves the background
  let to = target ?? TOP;
  let plan = await fillPlan(tabId, to, origin);
  if (!target && !plan?.username && !plan?.password) {
    const frame = await frameTarget(tabId);
    const inner = frame && (await fillPlan(tabId, frame, origin).catch(() => null));
    if (frame && inner) [to, plan] = [frame, inner];
  }
  if (!plan) return { filled: false };
  const values = valuesFor(entry, plan, followUp);
  if (!values.username && !values.password && !values.custom.length) return { filled: false };

  // Çok adımlı giriş (Google, Microsoft…): bu adımda yalnızca e-posta alanı var. Kullanıcı bu kaydı
  // seçti; şifre adımı aynı sitede belirince yalnızca şifre doldurulur (RAM, 2 dk, tek kullanımlık).
  const awaitPassword = !followUp && !plan.password && !!values.username && !!entry.password;
  if (awaitPassword) {
    await flows.begin(tabId, entryId, origin);
    await schedulePurge();
  } else if (!followUp) await flows.end(tabId);
  const cmd: FillCommand = {
    type: 'op:fill',
    origin,
    ...values,
    awaitPassword,
    submit: await autoSubmitEnabled(),
    overwrite: !followUp,
  };
  const res = await sendTo<FillResult>(tabId, to, cmd);
  const filled = res?.filled === true;
  if (filled) await markUsed(entryId);
  else if (awaitPassword) await flows.end(tabId);
  return { filled };
}

/** Şifre adımı belirdiğinde content script sorar; geçerli bir "devam" kaydı varsa yalnızca şifreyi doldurur. */
async function followupFill(from: Sender): Promise<{ filled: boolean }> {
  const entryId = await flows.take(from.tabId, from.tabUrl);
  if (!entryId || !(await readView())) return { filled: false };
  return autofill(from.tabId, entryId, { url: from.tabUrl, target: targetOf(from), followUp: true });
}

const targetOf = (from: Sender): Target => (from.frameId === 0 || !from.documentId ? { frameId: from.frameId } : { documentId: from.documentId });

// ---------------------------------------------------------------------------
// Sayfa içi autofill kartı
// ---------------------------------------------------------------------------

/** Kullanıcının "bu sitede gösterme" dediği host'lar (oturum boyunca). */
const dismissedHosts = new Set<string>();

/** Matches of every open vault in the order they are offered: closest address first, then last used. */
async function rankedMatches(tabUrl: string) {
  const mode = await matchMode();
  const list = (await openVaultPairs()).flatMap(({ id, name, v }) => v.matchForUrl(tabUrl, mode).map((match) => ({ match, id, name })));
  return rankMatches(list, tabUrl, await usage());
}

/** The saved domain this page imitates, if any (needs an open vault). */
async function imitated(tabUrl: string): Promise<string | null> {
  const view = await readView();
  return view ? imitatedDomain(tabUrl, view, await matchMode()) : null;
}

async function inlineState(tabUrl: string): Promise<InlineState> {
  const host = new URL(tabUrl).hostname;
  const st = await state();
  const pairs = await openVaultPairs();
  const submits = await autoSubmitEnabled();
  if (pairs.length === 0) return { status: st.status, host, items: [], submits };
  await touch();
  const refs = await vaultRefs();
  const multi = pairs.length > 1;
  const items: InlineItem[] = (await rankedMatches(tabUrl)).map(({ match: { entry }, id, name }) => ({
    id: entry.id,
    title: entry.title,
    username: entry.username || entry.email || '',
    hasTotp: entry.totp !== undefined,
    ...(multi ? { vault: { id, name, index: refs.findIndex((r) => r.id === id) } } : {}),
  }));
  const lookalike = items.length ? null : await imitated(tabUrl);
  return { status: 'unlocked', host, items, submits, ...(lookalike ? { lookalike } : {}) };
}

async function inlineShouldShow(tabUrl: string): Promise<boolean> {
  if (!isSecurePage(tabUrl)) return false;
  if (dismissedHosts.has(new URL(tabUrl).hostname)) return false;
  const st = await state();
  if (st.status === 'uninitialized') return false;
  if ((await openVaults()).length > 0) return (await inlineState(tabUrl)).items.length > 0;
  // Kilitliyken yalnızca kayıtlı hesabı olan sitelerde göster (kartta kilit açma alanı var)
  if (st.status === 'locked') return hasSiteInIndex(tabUrl);
  return (await inlineState(tabUrl)).items.length > 0;
}

// ---------------------------------------------------------------------------
// "Kaydedilsin mi?" — form gönderiminde yakalanan kimlik bilgileri
// ---------------------------------------------------------------------------
//
// The temporary side of this lives in SavePromptManager (session memory only). Here is what needs
// the vault: is it saved already, which account is meant, and the write the user approved.

const NEVER_SAVE = 'cfg:neverSave';

/** One thing at a time per tab: a result never overtakes its submission, a double click saves once. */
const queues = new Map<number, Promise<unknown>>();
function serial<T>(tabId: number, run: () => Promise<T>): Promise<T> {
  const next = (queues.get(tabId) ?? Promise.resolve()).then(run);
  queues.set(tabId, next.catch(() => undefined));
  return next;
}

const sameSite = (entry: VaultEntry, host: string): boolean =>
  entry.urls.some((u) => {
    const h = parseHost(u);
    return !!h && registrableDomain(h) === registrableDomain(host);
  });

/**
 * Already saved for this site (any subdomain of it): the same account with this password, or — when
 * no account name was typed (password-only step) — any login of the site with this password.
 */
async function alreadySaved(p: Pending): Promise<boolean> {
  return (await ownedEntries()).some(({ entry }) => entry.password === p.password && sameSite(entry, p.host) && (!p.username || signsInAs(entry, [p.username])));
}

/** Kayıtlı ve aynı kullanıcı adına (veya e-postaya) sahip giriş. */
function findExisting(v: Vault, url: string, username: string, mode: UrlMatchMode): VaultEntry | undefined {
  return username.trim() ? v.matchForUrl(url, mode).find((m) => signsInAs(m.entry, [username]))?.entry : undefined;
}

/** The accounts a submission can be saved to, and the one it most likely belongs to. */
async function saveOptions(p: Pending): Promise<ReturnType<typeof passwordCandidates>> {
  const found = passwordCandidates(await ownedEntries(), p.url, p.username);
  if (found.suggestedEntryId || p.username) return found;
  // Change forms rarely name the account: the old password tells, or there is only one to choose
  const view = await readView();
  const byOld = p.currentPassword ? found.candidates.filter((c) => view?.get(c.id)?.password === p.currentPassword) : [];
  const changes = p.kind === 'change-password' || p.kind === 'reset-password';
  const only = byOld.length === 1 ? byOld[0] : changes && found.candidates.length === 1 ? found.candidates[0] : undefined;
  return { ...found, suggestedEntryId: only?.id ?? null };
}

async function capture(from: Sender, req: MessageMap['content:capture']['req']): Promise<void> {
  const { tabId, tabUrl } = from;
  if (!isSecurePage(tabUrl) || (await isPausedHost(tabUrl))) return;
  const st = await state();
  if (st.status === 'uninitialized' || !st.prefs.promptAutoSave) return;
  // An account name alone does not push out a finished sign-in the user has yet to decide about
  if (!req.password && (await prompts.ready(tabId, tabUrl))) return;
  const pending = await prompts.merge(from, req);
  if (pending.password && ((await alreadySaved(pending)) || (await prompts.wasDismissed(pending)))) {
    await prompts.forget(tabId);
    return;
  }
  await prompts.hold(tabId, pending);
  await schedulePurge();
}

/** Several signals agreed on how the sign-in ended: ask now, or forget it. */
async function judged(tabId: number, tabUrl: string, verdict: 'success' | 'failure' | 'pending'): Promise<void> {
  if (await prompts.settle(tabId, tabUrl, verdict)) await sendToTop(tabId, { type: 'op:inline-show', mode: 'save' }).catch(() => undefined);
}

async function inlineMode(tabId: number, tabUrl: string): Promise<CardMode | null> {
  if (!isSecurePage(tabUrl) || (await isPausedHost(tabUrl))) return null;
  const prefs = await getPrefs();
  const p = await prompts.ready(tabId, tabUrl);
  if (p) {
    if (!prefs.promptAutoSave) return null;
    // The vault may have been opened since, or the login saved from another tab
    if (!(await alreadySaved(p))) return 'save';
    await prompts.forget(tabId);
  }
  return prefs.loginAutofill && (await inlineShouldShow(tabUrl)) ? 'fill' : null;
}

async function pendingInfo(tabId: number, tabUrl: string): Promise<PendingSave | null> {
  const p = await prompts.ready(tabId, tabUrl);
  if (!p) return null;
  const st = await state();
  const pairs = await openVaultPairs();
  const { candidates, suggestedEntryId } = await saveOptions(p);
  const suggested = candidates.find((c) => c.id === suggestedEntryId);
  const lookalike = await imitated(tabUrl);
  return {
    status: pairs.length > 0 ? 'unlocked' : st.status,
    host: p.host,
    url: p.url,
    username: p.username,
    update: !!suggested,
    vaults: pairs.map(({ id, name }) => ({ id, name })),
    vaultId: suggested?.vaultId ?? activeVaultId,
    candidates,
    suggestedEntryId,
    ...(lookalike ? { lookalike } : {}),
  };
}

/** The entry the user picked on a card. Only this site's logins are accepted. */
async function pickedEntry(url: string, username: string, entryId: string): Promise<{ v: Vault; entry: VaultEntry }> {
  const pick = passwordCandidates(await ownedEntries(), url, username).candidates.find((c) => c.id === entryId);
  const v = pick && (await openVaultPairs()).find((x) => x.id === pick.vaultId)?.v;
  const entry = pick && v?.get(pick.id);
  if (!v || !entry) throw new Error(t('errEntryNotFound'));
  return { v, entry };
}

/** Writes a login the user approved. The same account with the same password is never stored twice. */
async function storeLogin(
  v: Vault,
  existing: VaultEntry | undefined,
  login: { url: string; username: string; email: string; title: string; password: string },
): Promise<UUID> {
  const { url, username, email, title, password } = login;
  const host = new URL(url).hostname;
  let id: UUID;
  if (existing) {
    const next = attachPassword(existing, password, url, await matchMode(), { ...(title ? { title } : {}), username, email });
    await v.update(existing.id, next);
    id = existing.id;
  } else {
    const names = [username, email].filter(Boolean);
    const twin = v.list().find((e) => e.password === password && e.urls.some((u) => parseHost(u) === host) && (names.length ? signsInAs(e, names) : !e.username && !e.email));
    if (twin) return twin.id;
    const name = host.replace(/^www\./, '').replace(/^(accounts|login|auth|signin|id)\./, '');
    const fallback = (name.split('.')[0] ?? name).replace(/^./, (c) => c.toLocaleUpperCase('tr'));
    id = (await v.add({ ...emptyEntryInput(), title: title || fallback, username, ...(email ? { email } : {}), password, urls: [url] })).id;
  }
  void refreshPasskeyIndex(v);
  void backgroundSync();
  return id;
}

async function savePending(tabId: number, tabUrl: string, req: MessageMap['inline:save']['req']): Promise<boolean> {
  const { action, masterPassword, edits, vaultId, entryId } = req;
  const p = await prompts.get(tabId, tabUrl);
  if (!p?.password || !p.confirmed) return false;
  if (action !== 'save') {
    if (action === 'never') {
      const list = (await local.get<string[]>(NEVER_SAVE)) ?? [];
      await local.set(NEVER_SAVE, [...new Set([...list, p.host])]);
    }
    await prompts.dismiss(p);
    await prompts.forget(tabId);
    return false;
  }
  await cardTarget(tabId); // the click counts only on a card the user can see
  if (!(await getVault()) && masterPassword) await unlock(masterPassword);
  const active = await requireVault();
  // Kaydetmeden önce kartta düzenlenen kullanıcı adı / başlık (sınırlı uzunluk)
  const username = edits?.username?.trim().slice(0, 512) ?? p.username;
  const email = edits?.email?.trim().slice(0, 512) ?? '';
  const title = edits?.title?.trim().slice(0, 256) ?? '';
  let v = (vaultId && (await openVaultPairs()).find((x) => x.id === vaultId)?.v) || active;
  let existing: VaultEntry | undefined;
  if (entryId && entryId !== 'new') {
    ({ v, entry: existing } = await pickedEntry(p.url, p.username, entryId));
  } else if (entryId === undefined) {
    // The vault was locked when the card was drawn, so it could not offer a choice
    existing = findExisting(v, p.url, username || email, await matchMode());
    const { suggestedEntryId } = existing ? { suggestedEntryId: null } : await saveOptions({ ...p, username: username || email });
    if (suggestedEntryId) ({ v, entry: existing } = await pickedEntry(p.url, p.username, suggestedEntryId));
  }
  await storeLogin(v, existing, { url: p.url, username, email, title, password: p.password });
  await prompts.forget(tabId);
  return true;
}

/** "New entry" in the in-page menu: save what the user entered on the card, then fill it. */
async function createFromMenu(tabId: number, tabUrl: string, req: MessageMap['inline:create']['req']): Promise<{ filled: boolean }> {
  if (!req.password) return { filled: false };
  const target = await cardTarget(tabId);
  const active = await requireVault();
  const origin = originOf(tabUrl)!;
  const name = req.username.trim();
  const picked = req.entryId ? await pickedEntry(origin, name, req.entryId) : undefined;
  const isEmail = name.includes('@');
  const id = await storeLogin(picked?.v ?? active, picked?.entry, { url: origin, username: isEmail ? '' : name, email: isEmail ? name : '', title: '', password: req.password });
  // A sign-up form takes the new password in all its fields; otherwise it is a normal sign-in
  const res = await sendTo<{ filled?: boolean }>(tabId, target, { type: 'op:fill-new-password', origin, password: req.password, username: name });
  return res?.filled ? { filled: true } : autofill(tabId, id, { url: tabUrl, target });
}

// ---------------------------------------------------------------------------
// Mesaj yönlendirici
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Passkey (WebAuthn)
// ---------------------------------------------------------------------------
//
// Akış: sayfa navigator.credentials.* çağırır → webauthn-main → köprü → burası.
// Burada: (1) origin tarayıcının verdiği değerden alınır, (2) rpId bu origin için
// doğrulanır, (3) kullanıcıya izole karttan sorulur, (4) onay gelirse imzalanır.
// Kasada uygun passkey yoksa veya kullanıcı "başka yöntem" derse tarayıcının
// kendi akışına (Windows Hello, telefon, güvenlik anahtarı) düşülür.

interface PasskeyRequest {
  readonly requestId: string;
  readonly kind: 'create' | 'get';
  readonly origin: string;
  readonly rpId: string;
  readonly rpName: string;
  readonly create?: WebauthnCreateOptions;
  readonly get?: WebauthnGetOptions;
  readonly resolve: (r: WebauthnReply) => void;
}

const passkeyRequests = new Map<number, PasskeyRequest>();
/** Kilitliyken kartı yalnızca passkey'i olan sitelerde göstermek için rpId özetleri (SHA-256, düz metin değil). */
const PASSKEY_INDEX = 'cfg:passkeyRpHashes';

async function rpHash(rpId: string): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`op:${rpId}`)));
  return Array.from(d.slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

// Kilitliyken "bu sitede kayıt var mı?" sorusu için kayıtlı sitelerin özetleri (düz metin değil)
const SITE_INDEX = 'cfg:siteHashes';

/**
 * Index hash of a saved login's reach: its exact host (www. stripped) for host-matched logins,
 * its registrable domain for whole-domain ones. A page asks with both (see hasSiteInIndex).
 */
async function siteHash(urlOrHost: string, mode: UrlMatchMode): Promise<string | null> {
  const host = parseHost(urlOrHost);
  if (!host) return null;
  return rpHash(mode === 'domain' ? `site:${registrableDomain(host)}` : `host:${stripWww(host)}`);
}

/** Kasanın kendi depolama alanı (özet dizinleri her kasada ayrı tutulur). */
function storeOf(v: Vault): KeyValueStore {
  if (v === vault) return vlocal;
  for (const [id, o] of others) if (o === v) return new PrefixedStore(vaultPrefix(id));
  return vlocal;
}

/** Kilitliyken: herhangi bir kasanın dizininde var mı? */
async function anyIndexIncludes(key: string, hash: string): Promise<boolean> {
  for (const r of await vaultRefs()) {
    if (((await new PrefixedStore(vaultPrefix(r.id)).get<string[]>(key)) ?? []).includes(hash)) return true;
  }
  return false;
}

async function refreshSiteIndex(v: Vault): Promise<void> {
  const mode = await matchMode();
  const hashes = await Promise.all(v.list().flatMap((e) => e.urls.map((u) => siteHash(u, e.matchMode ?? mode))));
  await storeOf(v).set(SITE_INDEX, [...new Set(hashes.filter((h): h is string => !!h))]);
}

async function hasSiteInIndex(tabUrl: string): Promise<boolean> {
  for (const mode of ['host', 'domain'] as const) {
    const h = await siteHash(tabUrl, mode);
    if (h && (await anyIndexIncludes(SITE_INDEX, h))) return true;
  }
  return false;
}

async function refreshPasskeyIndex(v: Vault): Promise<void> {
  void refreshSiteIndex(v);
  const rps = new Set(v.list().flatMap((e) => (e.passkeys ?? []).map((p) => p.rpId)));
  await storeOf(v).set(PASSKEY_INDEX, await Promise.all([...rps].map(rpHash)));
}

function passkeysFor(v: Pick<Vault, 'list'>, rpId: string): Array<{ entry: VaultEntry; passkey: PasskeyCredential }> {
  return v.list().flatMap((entry) => (entry.passkeys ?? []).filter((p) => p.rpId === rpId).map((passkey) => ({ entry, passkey })));
}

function settlePasskey(tabId: number, r: WebauthnReply): void {
  const req = passkeyRequests.get(tabId);
  if (!req) return;
  passkeyRequests.delete(tabId);
  req.resolve(r);
}

const err = (name: string, message: string): WebauthnReply => ({ status: 'error', name, message });

async function handleWebauthn(p: MessageMap['content:webauthn']['req'], ctx: Ctx): Promise<WebauthnReply> {
  const { tabId } = requireTab(ctx);
  const origin = ctx.origin;
  if (!origin || !isSecurePage(`${origin}/`)) return { status: 'fallback' };
  const host = new URL(origin).hostname;
  const st = await state();
  if (st.status === 'uninitialized' || (await isPausedHost(`${origin}/`))) return { status: 'fallback' };
  if (p.kind === 'create' && !st.prefs.savePasskeys) return { status: 'fallback' };
  if (p.kind === 'get' && !st.prefs.authPasskeys) return { status: 'fallback' };

  let rpId: string;
  let rpName: string;
  if (p.kind === 'create') {
    rpId = (p.options.rp.id ?? host).toLowerCase();
    rpName = String(p.options.rp.name || rpId).slice(0, 100);
    if (!isValidRpId(rpId, host)) return err('SecurityError', 'rpId bu site için geçersiz.');
    if (!p.options.pubKeyCredParams.some((c) => c.alg === -7)) return { status: 'fallback' }; // yalnızca ES256
    const v = await readView();
    if (v) {
      const existing = new Set(passkeysFor(v, rpId).map((x) => x.passkey.credentialId));
      if (p.options.excludeCredentials.some((c) => existing.has(c.id))) {
        return err('InvalidStateError', 'Bu hesap için zaten bir passkey kayıtlı.');
      }
    }
  } else {
    rpId = (p.options.rpId ?? host).toLowerCase();
    rpName = rpId;
    if (!isValidRpId(rpId, host)) return err('SecurityError', 'rpId bu site için geçersiz.');
    // Açık tüm kasalarda ara; hiçbiri açık değilse kasaların özet dizinlerine bak
    const v = await readView();
    if (v) {
      const allow = new Set(p.options.allowCredentials.map((c) => c.id));
      const found = passkeysFor(v, rpId).filter((x) => allow.size === 0 || allow.has(x.passkey.credentialId));
      if (found.length === 0) return { status: 'fallback' };
    } else {
      if (!(await anyIndexIncludes(PASSKEY_INDEX, await rpHash(rpId)))) return { status: 'fallback' };
    }
  }

  // Aynı sekmede bekleyen eski istek varsa bırak
  settlePasskey(tabId, { status: 'fallback' });
  return new Promise<WebauthnReply>((resolve) => {
    passkeyRequests.set(tabId, {
      requestId: p.requestId,
      kind: p.kind,
      origin,
      rpId,
      rpName,
      ...(p.kind === 'create' ? { create: p.options } : { get: p.options }),
      resolve,
    });
    void sendToTop(tabId, { type: 'op:inline-show', mode: 'passkey', ...(p.kind === 'create' ? { side: 'right' as const } : {}) }).catch(() => settlePasskey(tabId, { status: 'fallback' }));
  });
}

async function passkeyPrompt(tabId: number): Promise<PasskeyPrompt | null> {
  const req = passkeyRequests.get(tabId);
  if (!req) return null;
  const st = await state();
  const v = await readView();
  let accounts: PasskeyAccount[] = [];
  if (v && req.kind === 'get') {
    const allow = new Set(req.get!.allowCredentials.map((c) => c.id));
    accounts = passkeysFor(v, req.rpId)
      .filter((x) => allow.size === 0 || allow.has(x.passkey.credentialId))
      .map((x) => ({ credentialId: x.passkey.credentialId, userName: x.passkey.userName || x.entry.username, title: x.entry.title }));
  }
  const user = req.create?.user;
  const { candidates, suggestedEntryId } =
    v && req.kind === 'create' ? passkeyCandidates(await ownedEntries(), req.rpId, req.origin, [user?.name ?? '', user?.displayName ?? '']) : { candidates: [], suggestedEntryId: null };
  return {
    kind: req.kind,
    status: v ? 'unlocked' : st.status,
    vaults: (await openVaultPairs()).map(({ id, name }) => ({ id, name })),
    vaultId: candidates.find((c) => c.id === suggestedEntryId)?.vaultId ?? activeVaultId,
    rpId: req.rpId,
    rpName: req.rpName,
    origin: req.origin,
    userName: req.create?.user.name ?? '',
    accounts,
    candidates,
    suggestedEntryId,
  };
}

async function respondPasskey(tabId: number, p: MessageMap['inline:passkey-respond']['req']): Promise<{ done: boolean }> {
  const req = passkeyRequests.get(tabId);
  if (!req) return { done: true };
  if (p.action === 'fallback') {
    settlePasskey(tabId, { status: 'fallback' });
    return { done: true };
  }
  if (p.action === 'cancel') {
    settlePasskey(tabId, err('NotAllowedError', 'Kullanıcı işlemi iptal etti.'));
    return { done: true };
  }

  await cardTarget(tabId);
  if (!(await getVault()) && p.masterPassword) await unlock(p.masterPassword);
  const active = await requireVault();
  let v = (req.kind === 'create' && p.vaultId && (await openVaultPairs()).find((x) => x.id === p.vaultId)?.v) || active;

  if (req.kind === 'create') {
    const o = req.create!;
    // The account the user picked: only an entry within this RP ID's scope is accepted
    let target: VaultEntry | undefined;
    if (p.entryId && p.entryId !== 'new') {
      const { candidates } = passkeyCandidates(await ownedEntries(), req.rpId, req.origin, [o.user.name, o.user.displayName]);
      const pick = candidates.find((c) => c.id === p.entryId);
      const owner = pick && (await openVaultPairs()).find((x) => x.id === pick.vaultId);
      if (!pick || !owner) throw new Error(t('errEntryNotFound'));
      v = owner.v;
      target = owner.v.get(pick.id as UUID);
      if (!target) throw new Error(t('errEntryNotFound'));
    }
    const { credential, result } = await createPasskey({
      origin: req.origin,
      rpId: req.rpId,
      rpName: req.rpName,
      userId: o.user.id,
      userName: String(o.user.name).slice(0, 256),
      userDisplayName: String(o.user.displayName ?? '').slice(0, 256),
      challenge: o.challenge,
    });
    // Seçilen hesaba ekle; seçim yoksa (eski kart) aynı site + aynı kullanıcı adıyla kayda, yoksa yeni kayıt
    const mode = await matchMode();
    const existing = target ?? (p.entryId === undefined ? findExisting(v, req.origin, credential.userName, mode) : undefined);
    if (existing) {
      await v.update(existing.id, attachPasskey(existing, credential, req.origin, mode));
    } else {
      await v.add({
        ...emptyEntryInput(),
        title: req.rpName,
        username: credential.userName,
        urls: [req.origin],
        passkeys: [credential],
      });
    }
    await refreshPasskeyIndex(v);
    void backgroundSync();
    settlePasskey(tabId, { status: 'ok', credential: { ...result } });
    return { done: true };
  }

  const match = passkeysFor((await readView()) ?? v, req.rpId).find((x) => x.passkey.credentialId === p.credentialId);
  if (!match) throw new Error(t('errPasskeyNotFound'));
  const allow = req.get!.allowCredentials;
  if (allow.length > 0 && !allow.some((c) => c.id === match.passkey.credentialId)) throw new Error(t('errPasskeyNotAllowed'));
  const result = await getAssertion(match.passkey, { origin: req.origin, rpId: req.rpId, challenge: req.get!.challenge });
  await markUsed(match.entry.id);
  settlePasskey(tabId, { status: 'ok', credential: { ...result } });
  return { done: true };
}

// ---------------------------------------------------------------------------
// QR seçimi: popup kapanır → sayfada seçim → sonuç + taslak oturum belleğinde → popup yeniden açılır
// ---------------------------------------------------------------------------

const QR_DRAFT = 'qr:draft';
const QR_RESULT = 'qr:result';

async function takeQrResume(): Promise<QrResume | null> {
  const [draft, result] = await Promise.all([
    session.get<QrDraft & { tabId: number }>(QR_DRAFT),
    session.get<{ text: string | null; error: string | null }>(QR_RESULT),
  ]);
  if (!draft || !result) return null;
  await Promise.all([session.remove(QR_DRAFT), session.remove(QR_RESULT), chrome.action.setBadgeText({ text: '' })]);
  const { tabId: _t, ...rest } = draft;
  return { draft: rest, text: result.text, error: result.error };
}

/** Popup'ı yeniden açar; tarayıcı izin vermezse simgeye rozet koyar (kullanıcı tıklayınca devam eder). */
async function reopenPopup(): Promise<void> {
  try {
    await chrome.action.openPopup();
  } catch {
    await chrome.action.setBadgeBackgroundColor({ color: '#2563eb' });
    await chrome.action.setBadgeText({ text: 'QR' });
  }
}

function requireTab(ctx: Ctx): { tabId: number; tabUrl: string } {
  if (ctx.tabId === undefined || !isSecurePage(ctx.tabUrl)) throw new Error(t('errPageNotAutofillable'));
  return { tabId: ctx.tabId, tabUrl: ctx.tabUrl };
}

function requireSender(ctx: Ctx): Sender {
  return { ...requireTab(ctx), frameId: ctx.frameId ?? 0, documentId: ctx.documentId ?? '' };
}

async function documentAlive(tabId: number, documentId: string): Promise<boolean> {
  if (!documentId) return false;
  return chrome.tabs.sendMessage(tabId, { type: 'op:inline-verify' } satisfies ContentCommand, { documentId }).then(() => true, () => false);
}


async function createLink(masterPassword: string): Promise<{ code: string }> {
  await requireVault();
  const meta = await cache.getMeta();
  if (!meta) throw new VaultNotFoundError();
  const key = await deriveKeyFromParams(masterPassword, meta.kdf);
  if (!(await checkVerifier(key, meta.verifier))) throw new WrongPasswordError();
  const cfg = await readStorageConfig(key);
  if (!cfg || cfg.kind === 'local') throw new Error(t('linkLocalVault'));
  const name = (await vaultRefs()).find((r) => r.id === activeVaultId)?.name;
  return { code: await createLinkCode(masterPassword, name ? { name, storage: cfg } : { storage: cfg }) };
}

type Handlers = { [P in MessageType]: (req: MessageMap[P]['req'], ctx: Ctx) => Promise<MessageMap[P]['res']> };

const handlers: Handlers = {
  getState: () => state(),
  bootstrap: async () => {
    const [st, [t]] = await Promise.all([state(), chrome.tabs.query({ active: true, lastFocusedWindow: true })]);
    // The vault's own tab is no site to fill
    const tab = t?.id !== undefined && t.url && !t.url.startsWith(chrome.runtime.getURL('')) ? { id: t.id, url: t.url } : null;
    if (st.status !== 'unlocked') return { firstSync: false, resume: null, state: st, entries: [], trash: [], suggested: [], tab, lastUsed: {} };
    const resume = await takeQrResume();
    await requireVault();
    // Tercih açıksa açık tüm kasaların kayıtları tek listede; her kaydın kasası ayrıca bildirilir.
    const pairs = await openVaultPairs();
    const suggested = tab ? (await rankedMatches(tab.url)).map(({ match }) => match.entry.id) : [];
    const entryVault: Record<string, string> = {};
    if (pairs.length > 1) for (const p of pairs) for (const e of [...p.v.list(), ...p.v.listTrash()]) entryVault[e.id] = p.id;
    return {
      firstSync: (await vlocal.get<boolean>(K.firstSync)) === true,
      resume,
      state: st,
      entries: pairs.flatMap((p) => p.v.list()),
      trash: pairs.flatMap((p) => p.v.listTrash()),
      suggested,
      tab,
      entryVault,
      lastUsed: await usage(),
    };
  },
  setup: (p) => setup(p),
  'link:create': (p) => createLink(p.masterPassword),
  unlock: (p) => unlock(p.masterPassword),
  lock: async () => {
    await lock();
    return state();
  },
  activity: async () => {
    if (await getVault()) await touch();
    return null;
  },
  listEntries: async (p) => {
    await requireVault();
    return (await openVaults()).flatMap((v) => v.search(p.query ?? ''));
  },
  matchUrl: async (p) => (await requireVault()).matchForUrl(p.url, await matchMode()),
  saveEntry: async (p) => {
    const target = !p.id && p.vaultId ? (await openVaultPairs()).find((x) => x.id === p.vaultId)?.v : undefined;
    const v = p.id ? await ownerOf(p.id) : (target ?? (await requireVault()));
    const e = p.id ? await v.update(p.id, p.input) : await v.add(p.input);
    void refreshPasskeyIndex(v);
    void backgroundSync();
    return e;
  },
  importEntries: async (p) => {
    const v = await requireVault();
    let added = 0;
    for (const input of p.entries) {
      await v.add(input);
      added++;
    }
    void refreshPasskeyIndex(v);
    void backgroundSync();
    return { added };
  },
  deleteEntry: async (p) => {
    await requireVault();
    const v = await ownerOf(p.id);
    if (p.permanent) await v.remove(p.id);
    else await v.trash(p.id);
    void refreshPasskeyIndex(v);
    void backgroundSync();
    return null;
  },
  restoreEntry: async (p) => {
    await requireVault();
    const v = await ownerOf(p.id);
    const e = await v.restore(p.id);
    void refreshPasskeyIndex(v);
    void backgroundSync();
    return e;
  },
  deleteEntries: async (p) => {
    await changeEntries(p.ids, async (v, id) => {
      if (!p.permanent) return v.trash(id);
      // For good only from the trash
      if (v.listTrash().some((e) => e.id === id)) await v.remove(id);
    });
    return null;
  },
  restoreEntries: async (p) => {
    await changeEntries(p.ids, (v, id) => v.restore(id));
    return null;
  },
  mergeEntries: async (p) => {
    await requireVault();
    const v = await ownerOf(p.keepId);
    // Only entries of the same vault are merged (each vault is encrypted and synced on its own)
    if (!v.get(p.keepId) || p.mergeIds.length === 0 || p.mergeIds.some((id) => !v.get(id))) throw new Error(t('errMergeVaults'));
    const e = await v.merge(p.keepId, p.mergeIds);
    await updateUsage((u) => moveUse(u, p.keepId, p.mergeIds));
    void refreshPasskeyIndex(v);
    void backgroundSync();
    return e;
  },
  entryUsed: async (p) => {
    if ((await readView())?.get(p.id)) await markUsed(p.id);
    return null;
  },
  sync: async () => syncActive(await requireVault()),
  setAutoLock: async (p) => {
    if (!Number.isFinite(p.minutes) || (p.minutes !== 0 && (p.minutes < 1 || p.minutes > 240))) {
      throw new Error(t('errAutoLockRange'));
    }
    const rounded = Math.round(p.minutes);
    await local.set(K.autoLock, rounded);
    if (rounded === 0) {
      const raw = await session.get<string>(sessKey(activeVaultId));
      if (raw) await vlocal.set(K.persistedKey, raw);
    } else {
      await vlocal.remove(K.persistedKey);
    }
    if (await getVault()) await touch();
    return state();
  },
  setClipboardClear: async (p) => {
    if (!Number.isFinite(p.seconds) || (p.seconds !== 0 && (p.seconds < 10 || p.seconds > 300))) {
      throw new Error(t('errClipboardRange'));
    }
    await local.set(K.clipboardClear, Math.round(p.seconds));
    return state();
  },
  setAutoSubmit: async (p) => {
    await local.set(K.autoSubmit, p.enabled === true);
    return state();
  },
  setTheme: async (p) => {
    await local.set(K.theme, p.theme);
    return state();
  },
  setPrefs: async (p) => {
    const cur = await getPrefs();
    await local.set(K.prefs, { ...cur, ...p });
    // The locked-state site index records each login's reach; rebuild it when the default changes
    if (p.matchWholeDomain !== undefined && p.matchWholeDomain !== cur.matchWholeDomain) {
      for (const v of await openVaults()) void refreshSiteIndex(v);
    }
    return state();
  },
  addNeverSave: async (p) => {
    const raw = p.host.trim().toLowerCase();
    let host = raw;
    try {
      host = new URL(raw.includes('://') ? raw : `https://${raw}`).hostname;
    } catch {
      /* ham metin */
    }
    if (!host || !host.includes('.')) throw new Error(t('errInvalidDomain'));
    const list = (await local.get<string[]>(NEVER_SAVE)) ?? [];
    await local.set(NEVER_SAVE, [...new Set([...list, host])]);
    return state();
  },
  removeNeverSave: async (p) => {
    const list = (await local.get<string[]>(NEVER_SAVE)) ?? [];
    await local.set(NEVER_SAVE, list.filter((h) => h !== p.host));
    dismissedHosts.delete(p.host);
    return state();
  },
  changeMasterPassword: async (p) => {
    const v = await requireVault();
    const meta = await cache.getMeta();
    if (!meta) throw new VaultNotFoundError();
    if (p.newPassword.length < 12) throw new Error(t('settingsNewPwTooShort'));
    const check = await deriveKeyFromParams(p.currentPassword, meta.kdf);
    if (!(await checkVerifier(check, meta.verifier))) throw new WrongPasswordError();

    const cfg = await readStorageConfig(v.key);
    const backend = cfg ? createBackend(cfg) : null;
    const { vault: nextVault, meta: nextMeta, key: newKey } = await v.rekey(p.newPassword, backend, cache);
    nextVault.lock();
    if (cfg) await vlocal.set(K.storageCfg, await encryptJson(newKey, nextMeta.kdf.salt, cfg));
    const raw = await exportRawKey(newKey);
    await session.set(sessKey(activeVaultId), raw);
    if ((await autoLockMinutes()) <= 0) await vlocal.set(K.persistedKey, raw);
    const safeKey = await importRawKey(raw);
    vault = await Vault.fromKey(safeKey, nextMeta, backend, cache);
    v.lock();
    void backgroundSync();
    return state();
  },
  autofill: (p) => autofill(p.tabId, p.entryId),
  'vaults:switch': async (p) => {
    if (p.id !== activeVaultId) await switchVault(p.id);
    return state();
  },
  'vaults:add': async (p) => {
    await addVault(p.name);
    return state();
  },
  'vaults:rename': async (p) => {
    const list = await vaultRefs();
    const name = p.name.trim().slice(0, 40);
    if (name) await local.set(VAULTS_KEY, list.map((v) => (v.id === p.id ? { ...v, name } : v)));
    return state();
  },
  emptyVault: async (p) => {
    await requireVault();
    const ref = (await vaultRefs()).find((r) => r.id === p.vaultId);
    const pair = (await openVaultPairs()).find((x) => x.id === p.vaultId);
    if (!ref || !pair) throw new Error(t('vaultsLocked'));
    if (p.confirmName.trim() !== ref.name) throw new Error(t('emptyNameMismatch'));
    // Ana şifre doğrulaması: kasanın kendi meta verisiyle
    const meta = await new EncryptedCache(new PrefixedStore(vaultPrefix(p.vaultId))).getMeta();
    if (!meta) throw new VaultNotFoundError();
    const check = await deriveKeyFromParams(p.masterPassword, meta.kdf);
    if (!(await checkVerifier(check, meta.verifier))) throw new WrongPasswordError();
    const v = pair.v;
    for (const e of [...v.list(), ...v.listTrash()]) await v.remove(e.id);
    void refreshPasskeyIndex(v);
    void backgroundSync();
    return state();
  },
  'vaults:remove': async (p) => {
    await removeVault(p.id);
    return state();
  },
  resetDevice: async () => {
    await lock();
    await local.clear();
    await switchVault(DEFAULT_VAULT_ID);
    return state();
  },

  'inline:check': async (p, ctx) => {
    if (!ctx.tabUrl || ctx.tabId === undefined) return { mode: null };
    if (!isSecurePage(ctx.tabUrl) || (await isPausedHost(ctx.tabUrl))) return { mode: null };
    const prefs = await getPrefs();
    if (p.otp && prefs.otpAutofill) {
      const st = await state();
      if (st.status === 'unlocked' || (await openVaults()).length > 0 ? (await otpPrompt(ctx.tabUrl)).items.length > 0 : st.status === 'locked' && (await hasSiteInIndex(ctx.tabUrl))) {
        return { mode: 'otp' };
      }
    }
    const mode = await inlineMode(ctx.tabId, ctx.tabUrl);
    // Bekleyen "kaydet" önce gelir. Kullanıcı yeni şifre alanındaysa öneri, sitenin "doldur" kartından önce gelir:
    // aksi halde kayıtlı hesabı olan (veya kasa kilitliyken) sitelerde öneri hiç açılmıyordu.
    if (mode === 'save') return { mode };
    // Looks like a site in the vault but is another one: say so where the password would go
    if (p.login && prefs.loginAutofill && !mode && (await imitated(ctx.tabUrl))) return { mode: 'menu' };
    if (p.newPassword && prefs.suggestPasswords) return { mode: 'generate' };
    return { mode };
  },
  'content:policy': async (_p, ctx) => {
    const { tabUrl } = requireTab(ctx);
    const icon = (await getPrefs()).loginAutofill && !(await isPausedHost(tabUrl)) && (await state()).status !== 'uninitialized';
    return { icon };
  },
  'content:show': async (p, ctx) => {
    const { tabId, frameId, documentId } = requireSender(ctx);
    if (frameId === 0 || !documentId || !ctx.origin) return null;
    const shown = await session.get<FrameTarget>(frameKey(tabId));
    if (p.mode === null) {
      if (shown?.documentId === documentId) await sendToTop(tabId, { type: 'op:inline-hide' }).catch(() => undefined);
      return null;
    }
    await session.set<FrameTarget>(frameKey(tabId), { documentId, origin: ctx.origin });
    await sendToTop(tabId, { type: 'op:inline-show', mode: p.mode, remote: true, ...(p.field ? { field: p.field } : {}) }).catch(() => undefined);
    return null;
  },
  'inline:generate-fill': async (p, ctx) => {
    const { tabId, tabUrl } = requireTab(ctx);
    const res = await sendTo<{ filled?: boolean }>(tabId, await cardTarget(tabId), { type: 'op:fill-new-password', origin: originOf(tabUrl)!, password: p.password });
    return { filled: res?.filled === true };
  },
  'inline:create': (p, ctx) => {
    const { tabId, tabUrl } = requireTab(ctx);
    return serial(tabId, () => createFromMenu(tabId, tabUrl, p));
  },
  'inline:otp-state': async (_p, ctx) => otpPrompt(requireTab(ctx).tabUrl),
  'inline:otp-fill': async (p, ctx) => {
    const { tabId, tabUrl } = requireTab(ctx);
    await requireAnyVault();
    const entry = (await readView())?.get(p.entryId);
    if (!entry?.totp) throw new Error(t('errEntryNoTotp'));
    // Phishing koruması: kod yalnızca kaydın sitesine doldurulur
    if (entryMatch(entry, tabUrl, await matchMode()) === 'none') throw new Error(t('errEntrySiteMismatch'));
    const res = await sendTo<{ filled?: boolean }>(tabId, await cardTarget(tabId), {
      type: 'op:fill-otp',
      origin: originOf(tabUrl)!,
      code: generateTotp(entry.totp).code,
      submit: await autoSubmitEnabled(),
    });
    if (res?.filled === true) await markUsed(entry.id);
    return { filled: res?.filled === true };
  },
  'content:capture': async (p, ctx) => {
    const from = requireSender(ctx);
    await serial(from.tabId, () => capture(from, p));
    return null;
  },
  'content:outcome': async (p, ctx) => {
    const { tabId, tabUrl } = requireTab(ctx);
    await serial(tabId, () => judged(tabId, tabUrl, p.verdict));
    return null;
  },
  'content:arrived': async (p, ctx) => {
    const from = requireSender(ctx);
    return serial(from.tabId, async () => {
      const res = await prompts.arrive(from, p, (id) => documentAlive(from.tabId, id));
      if (!res) return { awaiting: null };
      await judged(from.tabId, from.tabUrl, res.verdict);
      return { awaiting: res.verdict === 'pending' ? res.kind : null };
    });
  },
  qrStart: async (p) => {
    await session.set(QR_DRAFT, { ...p.draft, tabId: p.tabId });
    await session.remove(QR_RESULT);
    await chrome.scripting.executeScript({ target: { tabId: p.tabId, frameIds: [0] }, files: [qrPickerPath] });
    return null;
  },
  'content:qr-region': async (p, ctx) => {
    const { tabId } = requireTab(ctx);
    const draft = await session.get<{ tabId: number }>(QR_DRAFT);
    if (!draft || draft.tabId !== tabId) return null;
    let result: { text: string | null; error: string | null };
    try {
      // activeTab izni (popup bu sekmede açılmıştı) ekran görüntüsü için yeterli
      const dataUrl = await chrome.tabs.captureVisibleTab(ctx.windowId ?? chrome.windows.WINDOW_ID_CURRENT, { format: 'png' });
      const bmp = await bitmapFromDataUrl(dataUrl);
      const k = bmp.width / Math.max(1, p.viewportWidth); // CSS px → görüntü px (DPR)
      const text = decodeQr(bmp, { x: p.rect.x * k, y: p.rect.y * k, w: p.rect.w * k, h: p.rect.h * k });
      bmp.close();
      result = text ? { text, error: null } : { text: null, error: t('errQrNotFoundInArea') };
    } catch {
      result = { text: null, error: t('errQrCaptureFailed') };
    }
    await session.set(QR_RESULT, result);
    await reopenPopup();
    return null;
  },
  'content:qr-cancel': async () => {
    if (await session.get(QR_DRAFT)) await session.set(QR_RESULT, { text: null, error: null });
    await reopenPopup();
    return null;
  },
  'content:webauthn': (p, ctx) => handleWebauthn(p, ctx),
  'content:webauthn-abort': async (p, ctx) => {
    const { tabId } = requireTab(ctx);
    if (passkeyRequests.get(tabId)?.requestId === p.requestId) {
      settlePasskey(tabId, err('AbortError', 'İşlem iptal edildi.'));
      await sendToTop(tabId, { type: 'op:inline-close', done: true }).catch(() => undefined);
    }
    return null;
  },
  'inline:passkey-state': async (_p, ctx) => passkeyPrompt(requireTab(ctx).tabId),
  'inline:passkey-respond': async (p, ctx) => respondPasskey(requireTab(ctx).tabId, p),
  'content:followup': (_p, ctx) => followupFill(requireSender(ctx)),
  'inline:pending': async (_p, ctx) => {
    const { tabId, tabUrl } = requireTab(ctx);
    return pendingInfo(tabId, tabUrl);
  },
  'inline:save': async (p, ctx) => {
    const { tabId, tabUrl } = requireTab(ctx);
    return { saved: await serial(tabId, () => savePending(tabId, tabUrl, p)) };
  },
  'inline:state': async (_p, ctx) => inlineState(requireTab(ctx).tabUrl),
  'inline:unlock': async (p, ctx) => {
    const { tabUrl } = requireTab(ctx);
    await unlock(p.masterPassword);
    return inlineState(tabUrl);
  },
  'inline:fill': async (p, ctx) => {
    const { tabId, tabUrl } = requireTab(ctx);
    await requireAnyVault();
    const entry = (await readView())?.get(p.entryId);
    const res = await autofill(tabId, p.entryId, { url: tabUrl, target: await cardTarget(tabId) });
    const prefs = await getPrefs();
    let totp: string | null = null;
    if (res.filled && entry?.totp && prefs.autoCopyTotp) totp = generateTotp(entry.totp).code;
    return { filled: res.filled, totp };
  },
  'inline:close': async (p, ctx) => {
    const { tabId, tabUrl } = requireTab(ctx);
    if (p.forSite) dismissedHosts.add(new URL(tabUrl).hostname);
    const cmd: ContentCommand = { type: 'op:inline-close', done: p.done === true };
    const seen = await sendToTop<{ remote?: boolean }>(tabId, cmd).catch(() => undefined);
    const frame = seen?.remote ? await frameTarget(tabId) : null;
    if (frame) await sendTo(tabId, frame, cmd).catch(() => undefined);
    return null;
  },
};

const EXTENSION_URL = chrome.runtime.getURL('');

chrome.runtime.onMessage.addListener((msg: Request, sender, sendResponse: (r: Response<MessageType>) => void) => {
  if (typeof msg?.type !== 'string') return false;
  const from = verifySender(msg.type, sender, chrome.runtime.id, EXTENSION_URL);
  if (!from) return false;
  const { kind, ctx } = from;
  const handler = Object.hasOwn(handlers, msg.type) ? (handlers[msg.type] as (req: unknown, ctx: Ctx) => Promise<unknown>) : undefined;
  if (!handler) return false;
  // Our own pages are typed by the compiler; whatever comes out of a web page is checked field by field
  const payload: unknown = kind === 'popup' ? msg.payload : parsePayload(msg.type, msg.payload);
  if (payload === null) return false;

  vaultsReady
    .then(() => handler(payload, ctx))
    .then((data) => {
      // Popup and in-page cards are where entries, vaults and settings change: keep badges current
      if (kind !== 'content' && msg.type !== 'activity') scheduleBadgeRefresh();
      sendResponse({ ok: true, data } as Response<MessageType>);
    })
    .catch((e: unknown) => {
      const err = e instanceof Error ? e : new Error(String(e));
      const code = err instanceof GitHubError ? err.code : err instanceof CryptoError ? err.code : err.name;
      sendResponse({ ok: false, error: err.message, code });
    });
  return true; // asenkron yanıt
});

// ---------------------------------------------------------------------------
// Alarmlar ve yaşam döngüsü
// ---------------------------------------------------------------------------

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_LOCK) void lock();
  else if (alarm.name === ALARM_SYNC) void backgroundSync();
  else if (alarm.name === ALARM_PURGE) void purgeTemporary();
});

// Tarayıcı açılışında: otomatik kilitleme kapalıysa (0) kasayı açık tut, değilse temizle.
chrome.runtime.onStartup.addListener(() => {
  void (async () => {
    if ((await autoLockMinutes()) <= 0) {
      const v = await getVault();
      if (v) {
        const st = await state();
        if (st.storageKind !== 'local') {
          await chrome.alarms.create(ALARM_SYNC, { periodInMinutes: SYNC_PERIOD_MIN });
          void backgroundSync();
        }
      }
    } else {
      await lock();
    }
  })();
});

// Badge per tab: on switching tabs and on every navigation (Chrome clears a tab's badge when it navigates)
chrome.tabs.onActivated.addListener(({ tabId }) => {
  void chrome.tabs.get(tabId).then((tab) => updateBadge(tabId, tab.url)).catch(() => undefined);
});
chrome.tabs.onUpdated.addListener((tabId, info, tab) => {
  if (info.url !== undefined || info.status === 'complete') void updateBadge(tabId, tab.url).catch(() => undefined);
});
chrome.runtime.onInstalled.addListener(() => scheduleBadgeRefresh());

// Sekme kapanınca bekleyen kaydı temizle
chrome.tabs.onRemoved.addListener((tabId) => {
  void prompts.forget(tabId);
  void flows.end(tabId);
  void session.remove(frameKey(tabId));
  queues.delete(tabId);
  settlePasskey(tabId, { status: 'fallback' });
});

// Global klavye kısayolu (Ctrl+Shift+L → hızlı doldur veya kartı aç)
chrome.commands.onCommand.addListener((command) => {
  if (command !== 'quick-autofill') return;
  void (async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url || !isSecurePage(tab.url)) return;
    const { id: tabId, url } = tab;
    const matches = await rankedMatches(url);
    if (matches.length === 1) {
      const res = await autofill(tabId, matches[0]!.match.entry.id, { url }).catch(() => null);
      if (res?.filled) return;
    }
    // Several accounts (or a locked vault): let the user choose, where the fields are
    const top = await fillPlan(tabId, TOP, originOf(url)!).catch(() => null);
    const frame = top?.username || top?.password ? null : await frameTarget(tabId);
    const show: ContentCommand = { type: 'op:inline-show', mode: 'fill' };
    await sendTo(tabId, frame ?? TOP, show).catch(() => (frame ? sendToTop(tabId, show) : undefined)).catch(() => undefined);
  })();
});
