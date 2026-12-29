/**
 * Oturum + çoklu kasa (eklentideki background.ts ile aynı model):
 *  - Her kasanın şifreli önbelleği kendi önekiyle saklanır (varsayılan öneksiz, diğerleri `v:<id>:`),
 *    depolama yapılandırması ve biyometrik anahtarı Keychain'de kasa kimliği ekiyle.
 *  - Kasa listesi `vaults:list`, etkin (varsayılan) kasa `vaults:active`.
 *  - Ayarlar tüm kasalarda ortak. keepVaultsUnlocked açıkken kasa değiştirmek öncekini kilitlemez;
 *    liste, arama ve çöp kutusu tüm açık kasaları birlikte gösterir.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { Vault, WrongPasswordError } from '@core/vault';
import { EncryptedCache } from '@core/storage/adapter';
import { cameDown } from '@core/storage/sync';
import { fillMissingIcons, type IconMisses } from '@core/site-icon-fetch';
import { shrinkSiteIcon } from './siteIconShrink';
import { createBackend, type RemoteBackend } from '@core/storage';
import type { Base64, StorageConfig, UUID, VaultEntry, VaultEntryInput, VaultMeta } from '@core/types';
import { checkVerifier, deriveKeyFromParams, exportRawKey, importRawKey } from '@core/crypto';
import { createLinkCode as makeLinkCode } from '@core/link';
import i18n from '../i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { OpAutofill } from '../../modules/op-autofill';
import { forgetUsed, moveUsed } from './usage';
import { AsyncKvStore, vaultPrefix } from './kv';
import { disableBioKeys, enableBioKeys, forgetVaultKey, hasBioKeys, unwrapAll, wrapVaultKey } from './bioKeys';
import {
  type AppSettings, DEFAULT_SETTINGS, DEFAULT_VAULT_ID, clearBioKey, loadBioKey, loadSettings, loadStorageConfig,
  saveSettings, saveStorageConfig,
} from './settings';

type Status = 'loading' | 'setup' | 'locked' | 'unlocked';

export interface VaultRef {
  readonly id: string;
  readonly name: string;
}

export interface VaultInfo extends VaultRef {
  /** Cihazdaki sıra: renk noktası (vaultDot) için. */
  index: number;
  initialized: boolean;
  open: boolean;
  storage: StorageConfig;
  /** Açıksa kayıt sayısı. */
  count: number | null;
}

interface Session {
  status: Status;
  settings: AppSettings;
  /** Etkin kasanın deposu. */
  storage: StorageConfig;
  vaults: VaultInfo[];
  activeVaultId: string;
  /** Tüm açık kasaların kayıtları (keepVaultsUnlocked kapalıysa yalnızca etkin kasa). */
  entries: VaultEntry[];
  trash: VaultEntry[];
  /** Kaydın ait olduğu kasa kimliği. */
  vaultOf(entryId: UUID): string;
  syncing: boolean;
  lastSyncError: string | null;
  /** The active vault was just connected and its entries have not come down yet. */
  firstSync: boolean;
  /** Opens it anyway after a failed sync; the next start asks again. */
  skipFirstSync(): void;
  updateSettings(patch: Partial<AppSettings>): Promise<void>;
  /** Etkin kasayı kurar: yeni kasa oluşturur veya seçilen depodaki kasaya bağlanır. */
  setup(password: string, storage: StorageConfig): Promise<'created' | 'joined'>;
  /** vaultId verilmezse etkin kasa; diğer kasalar etkin kasayı değiştirmeden açılır. */
  unlock(password: string, vaultId?: string): Promise<void>;
  /** Tek biyometri istemiyle sarılı anahtarı olan tüm kasaları açar. */
  unlockBiometric(prompt: string): Promise<boolean>;
  lock(): void;
  /** vaultId verilmezse etkin kasaya ekler. */
  add(input: VaultEntryInput, vaultId?: string): Promise<VaultEntry>;
  update(id: UUID, input: VaultEntryInput): Promise<VaultEntry>;
  /** Kaydı başka bir açık kasaya taşır (yeni kasaya ekler, eskisinden siler). */
  move(id: UUID, input: VaultEntryInput, toVaultId: string): Promise<VaultEntry>;
  trashEntry(id: UUID): Promise<void>;
  /** Aynı kasadaki kayıtları `keepId` içinde birleştirir; diğerleri çöp kutusuna gider. */
  merge(keepId: UUID, otherIds: readonly UUID[]): Promise<VaultEntry>;
  restore(id: UUID): Promise<void>;
  removeForever(id: UUID): Promise<void>;
  sync(): Promise<void>;
  changeMasterPassword(current: string, next: string): Promise<void>;
  setBiometric(on: boolean): Promise<void>;
  switchVault(id: string): Promise<void>;
  addVault(name: string): Promise<void>;
  renameVault(id: string, name: string): Promise<void>;
  removeVault(id: string): Promise<void>;
  /** Kasadaki tüm kayıtları (çöp dahil) kalıcı siler; ad ve ana parola doğrulanır. */
  emptyVault(id: string, confirmName: string, password: string): Promise<void>;
  /** Etkin kasanın depolama ayarlarını ana parolayla şifreli bir cihaz bağlama koduna çevirir. */
  createLinkCode(password: string): Promise<string>;
  resetApp(): Promise<void>;
}

const Ctx = createContext<Session | null>(null);
export const useSession = (): Session => {
  const s = useContext(Ctx);
  if (!s) throw new Error('SessionProvider eksik');
  return s;
};

const LOCAL: StorageConfig = { kind: 'local' };
const root = new AsyncKvStore();
const VAULTS_KEY = 'vaults:list';
const ICON_MISSES_KEY = 'siteIcons:misses';
const iconMisses: IconMisses = {
  get: async (host) => (await root.get<Record<string, number>>(ICON_MISSES_KEY))?.[host],
  set: async (host, at) => { await root.set(ICON_MISSES_KEY, { ...((await root.get<Record<string, number>>(ICON_MISSES_KEY)) ?? {}), [host]: at }); },
};
const ACTIVE_VAULT_KEY = 'vaults:active';
const FIRST_SYNC_KEY = 'cfg:firstSync';

interface Slot {
  id: string;
  kv: AsyncKvStore;
  cache: EncryptedCache;
  storage: StorageConfig;
  client: RemoteBackend | null;
  meta: VaultMeta | null;
  vault: Vault | null;
  firstSync: boolean;
}

async function loadSlot(id: string): Promise<Slot> {
  const kv = new AsyncKvStore(vaultPrefix(id));
  const cache = new EncryptedCache(kv);
  const storage = (await loadStorageConfig(id)) ?? LOCAL;
  const meta = (await cache.getMeta().catch(() => undefined)) ?? null;
  const firstSync = (await kv.get<boolean>(FIRST_SYNC_KEY)) === true;
  return { id, kv, cache, storage, client: createBackend(storage), meta, vault: null, firstSync };
}

async function readRefs(): Promise<VaultRef[]> {
  const list = (await root.get<VaultRef[]>(VAULTS_KEY)) ?? [];
  if (!list.some((v) => v.id === DEFAULT_VAULT_ID)) list.unshift({ id: DEFAULT_VAULT_ID, name: i18n.t('vaultDefaultName') });
  return list;
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [refs, setRefs] = useState<VaultRef[]>([]);
  const [activeId, setActiveId] = useState(DEFAULT_VAULT_ID);
  /** Slot'lar ref'te; değişince sürüm artırılarak yeniden render edilir. */
  const slots = useRef(new Map<string, Slot>());
  const [rev, setRev] = useState(0);
  const bump = useCallback(() => setRev((r) => r + 1), []);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const bgAt = useRef<number | null>(null);
  const activeRef = useRef(activeId);
  activeRef.current = activeId;
  const keepRef = useRef(settings.keepVaultsUnlocked);
  keepRef.current = settings.keepVaultsUnlocked;

  const slot = useCallback((id = activeRef.current): Slot => {
    const s = slots.current.get(id);
    if (!s) throw new Error(i18n.t('vaultsLocked'));
    return s;
  }, []);

  useEffect(() => {
    (async () => {
      const s = await loadSettings();
      setSettings(s);
      const list = await readRefs();
      for (const r of list) slots.current.set(r.id, await loadSlot(r.id));
      const act = (await root.get<string>(ACTIVE_VAULT_KEY)) ?? DEFAULT_VAULT_ID;
      setRefs(list);
      setActiveId(list.some((r) => r.id === act) ? act : DEFAULT_VAULT_ID);
      bump();
    })()
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [bump]);

  /** Görünür (açık) kasalar: etkin kasa ve tercih açıksa diğer açık kasalar. */
  const visibleSlots = useCallback((): Slot[] => {
    const all = refs.map((r) => slots.current.get(r.id)).filter((s): s is Slot => !!s?.vault);
    return keepRef.current ? all : all.filter((s) => s.id === activeRef.current);
  }, [refs]);

  const ownerOf = useCallback(
    (id: UUID): Slot => {
      for (const s of slots.current.values()) {
        if (s.vault && (s.vault.get(id) || s.vault.listTrash().some((e) => e.id === id))) return s;
      }
      return slot();
    },
    [slot],
  );

  const iconsRef = useRef(settings.siteIcons);
  iconsRef.current = settings.siteIcons;
  /** Missing site icons, straight from the sites (see src/core/site-icon-fetch.ts). */
  const fillIcons = useCallback(
    async (list: Slot[]) => {
      if (!iconsRef.current) return;
      let added = 0;
      for (const s of list) if (s.vault) added += await fillMissingIcons(s.vault, fetch, { misses: iconMisses, shrink: shrinkSiteIcon }).catch(() => 0);
      if (added) bump();
    },
    [bump],
  );

  const syncSlots = useCallback(
    async (list: Slot[]) => {
      const targets = list.filter((s) => s.vault && s.client);
      if (!targets.length) return;
      setSyncing(true);
      const errs: string[] = [];
      for (const s of targets) {
        try {
          const r = await s.vault!.sync();
          errs.push(...r.errors.map((e) => e.message));
          if (cameDown(r)) {
            s.firstSync = false;
            await s.kv.remove(FIRST_SYNC_KEY);
          }
        } catch (e) {
          errs.push((e as Error).message);
        }
      }
      setLastSyncError(errs.length ? errs.join('\n') : null);
      setSyncing(false);
      bump();
      void fillIcons(targets);
    },
    [bump, fillIcons],
  );

  const skipFirstSync = useCallback(() => {
    const s = slots.current.get(activeRef.current);
    if (s) s.firstSync = false;
    bump();
  }, [bump]);

  const doSync = useCallback(() => syncSlots(visibleSlots()), [syncSlots, visibleSlots]);

  const bioRef = useRef(settings.biometric);
  bioRef.current = settings.biometric;

  const opened = useCallback(
    (s: Slot, v: Vault) => {
      s.vault = v;
      bump();
      if (s.client) void syncSlots([s]);
      else void fillIcons([s]);
      // Biyometri açıksa bu kasanın anahtarını da sar: sonraki Face ID tüm kasaları açar.
      if (bioRef.current) void exportRawKey(v.key).then((raw) => wrapVaultKey(s.id, raw)).catch(() => undefined);
    },
    [bump, syncSlots, fillIcons],
  );

  const lock = useCallback(() => {
    for (const s of slots.current.values()) {
      s.vault?.lock();
      s.vault = null;
    }
    bump();
  }, [bump]);

  // Otomatik kilit: arka planda geçen süreye göre (tüm kasalar)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') {
        bgAt.current ??= Date.now();
      } else if (st === 'active') {
        const since = bgAt.current;
        bgAt.current = null;
        if (since != null && Date.now() - since >= settings.autoLockMinutes * 60_000) lock();
      }
    });
    return () => sub.remove();
  }, [settings.autoLockMinutes, lock]);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveSettings(next);
      return next;
    });
  }, []);

  const setup = useCallback(
    async (password: string, cfg: StorageConfig) => {
      const s = slot();
      const client = createBackend(cfg);
      const remoteMeta = client ? await client.getMeta() : null;
      if (remoteMeta) {
        // Var olan uzak kasaya bağlan (önce parolayı doğrula, sonra kaydet)
        const meta = remoteMeta.value;
        const v = await Vault.unlock(password, meta, client, new EncryptedCache(s.kv), { extractable: true });
        await s.cache.putMeta(meta, remoteMeta.sha);
        await saveStorageConfig(cfg, s.id);
        await s.kv.set(FIRST_SYNC_KEY, true);
        setLastSyncError(null);
        Object.assign(s, { storage: cfg, client, meta, firstSync: true });
        opened(s, v);
        return 'joined' as const;
      }
      const v = await Vault.create(password, client, s.cache, { extractable: true });
      await saveStorageConfig(cfg.kind === 'local' ? null : cfg, s.id);
      Object.assign(s, { storage: cfg, client, meta: (await s.cache.getMeta()) ?? null });
      opened(s, v);
      return 'created' as const;
    },
    [opened, slot],
  );

  const unlock = useCallback(
    async (password: string, vaultId?: string) => {
      const s = slot(vaultId);
      let meta = s.meta ?? (await Vault.loadMeta(s.client, s.cache));
      if (!meta) throw new Error('Kasa bulunamadı.');
      try {
        const v = await Vault.unlock(password, meta, s.client, s.cache, { extractable: true });
        s.meta = meta;
        opened(s, v);
      } catch (e) {
        // Parola başka bir cihazda değiştirilmiş olabilir → güncel meta ile tekrar dene
        if (!(e instanceof WrongPasswordError) || !s.client) throw e;
        const fresh = await Vault.loadMeta(s.client, s.cache).catch(() => null);
        if (!fresh || fresh.verifier.data === meta.verifier.data) throw e;
        meta = fresh;
        const v = await Vault.unlock(password, meta, s.client, s.cache, { extractable: true });
        await s.cache.putMeta(meta, await s.cache.getMetaSha());
        s.meta = meta;
        opened(s, v);
      }
    },
    [opened, slot],
  );

  const unlockBiometric = useCallback(
    async (prompt: string) => {
      const active = slot();
      if (!active.meta || !settings.biometric) return false;
      try {
        if (!(await hasBioKeys())) {
          // Eski sürüm: kasa başına anahtar → bir kez aç, yeni şemaya taşı
          const raw = await loadBioKey(prompt, active.id);
          if (!raw) return false;
          await enableBioKeys(true);
          opened(active, await Vault.fromKey(await importRawKey(raw as Base64), active.meta, active.client, active.cache));
          await clearBioKey(active.id).catch(() => undefined);
          return true;
        }
        const keys = await unwrapAll(prompt);
        let ok = false;
        for (const [id, raw] of keys) {
          const s = slots.current.get(id);
          if (!s?.meta || s.vault) {
            ok ||= !!s?.vault && id === active.id;
            continue;
          }
          // Tercih kapalıysa yalnızca etkin kasa açılır
          if (!keepRef.current && id !== active.id) continue;
          try {
            s.vault = await Vault.fromKey(await importRawKey(raw as Base64), s.meta, s.client, s.cache);
            if (id === active.id) ok = true;
          } catch {
            // anahtar artık geçersiz (parola başka cihazda değişti) → bu kasa parolayla açılır
          }
        }
        bump();
        void syncSlots([...slots.current.values()].filter((x) => x.vault));
        return ok;
      } catch {
        return false;
      }
    },
    [settings.biometric, opened, slot, bump, syncSlots],
  );

  const mutate = useCallback(
    async <T,>(s: Slot, fn: (v: Vault) => Promise<T>): Promise<T> => {
      if (!s.vault) throw new Error(i18n.t('vaultsLocked'));
      const out = await fn(s.vault);
      bump();
      void syncSlots([s]);
      return out;
    },
    [bump, syncSlots],
  );

  const changeMasterPassword = useCallback(
    async (current: string, next: string) => {
      const s = slot();
      if (!s.meta || !s.vault) throw new Error('Kasa bulunamadı.');
      await Vault.unlock(current, s.meta, null, new EncryptedCache(s.kv)); // mevcut parolayı doğrula
      const { vault, meta: newMeta, key } = await s.vault.rekey(next, s.client, s.cache);
      s.meta = newMeta;
      opened(s, vault);
    },
    [opened, slot],
  );

  const setBiometric = useCallback(
    async (on: boolean) => {
      // Tek anahtar çifti; her açık kasanın anahtarı açık anahtarla sarılır.
      if (on) {
        await enableBioKeys();
        for (const s of slots.current.values()) if (s.vault) await wrapVaultKey(s.id, await exportRawKey(s.vault.key));
      } else {
        await disableBioKeys();
        for (const id of slots.current.keys()) await clearBioKey(id).catch(() => undefined);
      }
      bioRef.current = on;
      await updateSettings({ biometric: on });
    },
    [updateSettings],
  );

  const switchVault = useCallback(
    async (id: string) => {
      if (!slots.current.has(id)) throw new Error(i18n.t('vaultsLocked'));
      if (!keepRef.current) {
        const cur = slots.current.get(activeRef.current);
        cur?.vault?.lock();
        if (cur) cur.vault = null;
      }
      await root.set(ACTIVE_VAULT_KEY, id);
      setActiveId(id);
      bump();
    },
    [bump],
  );

  const addVault = useCallback(
    async (name: string) => {
      const id = Math.random().toString(16).slice(2, 10);
      const clean = name.trim().slice(0, 40) || `${i18n.t('vaultDefaultName')} ${refs.length + 1}`;
      const list = [...refs, { id, name: clean }];
      slots.current.set(id, await loadSlot(id));
      await root.set(VAULTS_KEY, list);
      setRefs(list);
      await switchVault(id);
    },
    [refs, switchVault],
  );

  const renameVault = useCallback(
    async (id: string, name: string) => {
      const clean = name.trim().slice(0, 40);
      if (!clean) return;
      const list = refs.map((r) => (r.id === id ? { ...r, name: clean } : r));
      await root.set(VAULTS_KEY, list);
      setRefs(list);
    },
    [refs],
  );

  const removeVault = useCallback(
    async (id: string) => {
      // Varsayılan kasa öneksiz saklandığı için kaldırılamaz (sıfırlama ile temizlenir).
      if (id === DEFAULT_VAULT_ID) throw new Error(i18n.t('errVaultDefaultRemove'));
      const rest = refs.filter((r) => r.id !== id);
      if (rest.length === refs.length) return;
      if (id === activeRef.current) await switchVault(rest[0]?.id ?? DEFAULT_VAULT_ID);
      const s = slots.current.get(id);
      s?.vault?.lock();
      // Yalnızca bu cihazdaki önbellek ve ayar silinir; uzak depodaki veri kalır.
      await s?.kv.clear();
      await saveStorageConfig(null, id);
      await clearBioKey(id);
      await forgetVaultKey(id);
      await OpAutofill?.removeVault(id).catch(() => undefined);
      slots.current.delete(id);
      await root.set(VAULTS_KEY, rest);
      setRefs(rest);
      bump();
    },
    [refs, switchVault, bump],
  );

  const emptyVault = useCallback(
    async (id: string, confirmName: string, password: string) => {
      const ref = refs.find((r) => r.id === id);
      const s = slots.current.get(id);
      if (!ref || !s?.vault) throw new Error(i18n.t('vaultsLocked'));
      if (confirmName.trim() !== ref.name) throw new Error(i18n.t('emptyNameMismatch'));
      const meta = (await s.cache.getMeta()) ?? s.meta;
      if (!meta) throw new Error('Kasa bulunamadı.');
      const check = await deriveKeyFromParams(password, meta.kdf);
      if (!(await checkVerifier(check, meta.verifier))) throw new WrongPasswordError();
      const v = s.vault;
      for (const e of [...v.list(), ...v.listTrash()]) await v.remove(e.id);
      bump();
      void syncSlots([s]);
    },
    [refs, bump, syncSlots],
  );

  const createLinkCode = useCallback(
    async (password: string) => {
      const s = slots.current.get(activeId);
      if (!s?.vault) throw new Error(i18n.t('vaultsLocked'));
      if (s.storage.kind === 'local') throw new Error(i18n.t('linkLocalVault'));
      const meta = (await s.cache.getMeta()) ?? s.meta;
      if (!meta) throw new Error('Kasa bulunamadı.');
      const check = await deriveKeyFromParams(password, meta.kdf);
      if (!(await checkVerifier(check, meta.verifier))) throw new WrongPasswordError();
      const name = refs.find((r) => r.id === activeId)?.name;
      return makeLinkCode(password, name ? { name, storage: s.storage } : { storage: s.storage });
    },
    [activeId, refs],
  );

  const resetApp = useCallback(async () => {
    lock();
    await AsyncStorage.removeItem('op-af-pub');
    await forgetUsed();
    await OpAutofill?.reset().catch(() => undefined);
    for (const id of slots.current.keys()) {
      await saveStorageConfig(null, id);
      await clearBioKey(id);
    }
    await disableBioKeys();
    await root.clear(); // tüm kasaların önbelleği + kasa listesi
    slots.current.clear();
    slots.current.set(DEFAULT_VAULT_ID, await loadSlot(DEFAULT_VAULT_ID));
    const list = await readRefs();
    setRefs(list);
    setActiveId(DEFAULT_VAULT_ID);
    await updateSettings({ biometric: false });
    bump();
  }, [lock, updateSettings, bump]);

  const value = useMemo<Session>(() => {
    const active = slots.current.get(activeId);
    const status: Status = loading || !active ? 'loading' : !active.meta ? 'setup' : active.vault ? 'unlocked' : 'locked';
    const vis = visibleSlots();
    const vaults: VaultInfo[] = refs.map((r, index) => {
      const s = slots.current.get(r.id);
      return {
        ...r, index, initialized: !!s?.meta, open: !!s?.vault, storage: s?.storage ?? LOCAL,
        count: s?.vault ? s.vault.list().length : null,
      };
    });
    const entries = vis.flatMap((s) => s.vault!.list());
    const trash = vis.flatMap((s) => s.vault!.listTrash());
    const owner = new Map<string, string>();
    for (const s of vis) for (const e of [...s.vault!.list(), ...s.vault!.listTrash()]) owner.set(e.id, s.id);
    return {
      status, settings, storage: active?.storage ?? LOCAL, vaults, activeVaultId: activeId, entries, trash,
      vaultOf: (id) => owner.get(id) ?? activeId,
      syncing, lastSyncError, updateSettings, setup, unlock, unlockBiometric, lock,
      firstSync: !!active?.vault && active.firstSync, skipFirstSync,
      add: (i, vaultId) => mutate(slot(vaultId ?? activeId), (v) => v.add(i)),
      update: (id, i) => mutate(ownerOf(id), (v) => v.update(id, i)),
      move: async (id, i, to) => {
        const from = ownerOf(id);
        if (from.id === to) return mutate(from, (v) => v.update(id, i));
        const created = await mutate(slot(to), (v) => v.add(i));
        await mutate(from, (v) => v.remove(id));
        return created;
      },
      trashEntry: (id) => mutate(ownerOf(id), (v) => v.trash(id)).then(() => undefined),
      merge: (keepId, otherIds) => mutate(ownerOf(keepId), async (v) => {
        const kept = await v.merge(keepId, otherIds);
        await moveUsed(keepId, otherIds);
        return kept;
      }),
      restore: (id) => mutate(ownerOf(id), (v) => v.restore(id)).then(() => undefined),
      removeForever: (id) => mutate(ownerOf(id), (v) => v.remove(id)),
      sync: doSync,
      changeMasterPassword, setBiometric,
      switchVault, addVault, renameVault, removeVault, emptyVault, createLinkCode, resetApp,
    };
    // rev: slot içerikleri değişince yeniden hesapla
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev, loading, activeId, refs, settings, syncing, lastSyncError, skipFirstSync, updateSettings, setup, unlock, unlockBiometric, lock,
    mutate, slot, ownerOf, visibleSlots, doSync, changeMasterPassword, setBiometric, switchVault, addVault,
    renameVault, removeVault, emptyVault, createLinkCode, resetApp]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
