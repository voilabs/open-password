import { TotpQr } from './TotpQr';
import { Duplicates, MergeWith, countSuggestions, type Merge } from './Duplicates';
import { ScreenQrCapture } from './ScreenQrCapture';
import { QuickSave } from './QuickSave';
import { FirstSync } from './FirstSync';
import { LinkCodeFields, LinkDevice } from './DeviceLink';
import { brandIcon, inkOn, isEntryIcon, siteHost } from '../../../src/core/site-icon';
import { fillSiteIcons, forgetIconMisses, setSiteIconsEnabled, siteIconsEnabled } from './site-icons';
import { createLinkCode } from '../../../src/core/link';
import { startAutoSync, type SyncState } from '../src/auto-sync';
import brandLogo from './assets/logo.png';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Engine, describeStorage, type OpenVault, type VaultRecord } from '../src/engine';
import { exportRawKey } from '../../../src/core/crypto';
import { generatePassword, passwordStrength, DEFAULT_PASSWORD_OPTIONS, type PasswordOptions } from '../../../src/core/generator';
import { generateTotp, parseTotpInput } from '../../../src/core/totp';
import { analyzeVaultHealth } from '../../../src/core/health';
import { emptyEntryInput } from '../../../src/core/vault';
import { parseImportFile } from '../../../src/core/transfer';
import type { StorageConfig, VaultEntry, VaultEntryInput } from '../../../src/core/types';
import {
  LocalStore, autoLockMinutes, autostart, copyText, inTauri, markUsed, moveUsed, native, nativeFetch, onViewMode, onLockRequested, pickVaultFolder,
  appVersion, serverStatus, setServerEnabled, setServerToken, setAutoLockMinutes, setDesktopSession, windowAction, type ServerStatus, type ViewMode,
} from './platform';
import { useT, useI18n, tNow, LANGS, I18nProvider, type Lang, type LangPref, type T } from './i18n';
import { checkForUpdate, dismiss, installUpdate, isDismissed, startUpdateChecks, useUpdate, type Install } from './update';
import { IBack, IClock, ICopy, IEdit, IEye, IFolder, IGear, IGlobe, IKey, ILock, IPlus, IPower, ISearch, IShield, IStar, ISync, ITrash, IWand } from './icons';

/** A link code for a folder vault carries this app's current pairing key, not the one saved when the vault was added. */
async function linkStorage(config: StorageConfig): Promise<Exclude<StorageConfig, { kind: 'local' }>> {
  if (config.kind === 'local') throw new Error('A vault kept only in this app has no link code.');
  if (config.kind !== 'desktop') return config;
  const status = await serverStatus();
  return { ...config, token: status?.token || config.token };
}

type Filter = 'all' | 'favorites' | 'totp' | 'trash';

/* the entries one filter shows: favourites, or the logins that have a 2FA code */
const byFilter = (list: VaultEntry[], f: Filter) => (f === 'favorites' ? list.filter((e) => e.favorite) : f === 'totp' ? list.filter((e) => e.totp) : list);
type Pane = { kind: 'view'; id: string } | { kind: 'edit'; id: string | null } | { kind: 'generator' } | { kind: 'health' } | { kind: 'settings' } | { kind: 'none' };

/* small site icon for the merge lists */
const entryIcon = (e: VaultEntry) => <Avatar title={e.title} url={e.urls[0]} icon={e.icon} />;

const errText = (e: unknown): string => ((e as Error)?.name === 'WrongPasswordError' ? tNow('wrongPassword') : (e as Error)?.message ?? String(e));

/* ================================================================ shell */

export function App() {
  const shell = useRef<HTMLDivElement>(null);
  const [opening, setOpening] = useState(0);
  const [mode, setMode] = useState<ViewMode>('mini');
  useEffect(() => {
    let off = () => {};
    let disposed = false;
    void onViewMode(m => { setMode(m); setOpening(n => n + 1); }).then(f => { if (disposed) f(); else off = f; });
    return () => { disposed = true; off(); };
  }, []);
  useEffect(() => {
    if (!shell.current || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animation = shell.current.animate([{ opacity: 0, transform: 'translateY(14px) scale(.97)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }], { duration: 240, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'both' });
    return () => animation.cancel();
  }, [mode, opening]);
  // The tray and save panels hide as soon as they lose focus or on Escape
  useEffect(() => {
    const blur = () => void native('hide_window');
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') void native('hide_window'); };
    window.addEventListener('keydown', escape);
    window.addEventListener('blur', blur);
    return () => { window.removeEventListener('blur', blur); window.removeEventListener('keydown', escape); };
  }, [mode]);
  useEffect(() => { startUpdateChecks(); }, []);
  return (
    <I18nProvider onLang={trayLabels}>
      <div ref={shell} className={`shell ${mode}`}>
        <div className="shell-body"><Screens mode={mode} /></div>
      </div>
    </I18nProvider>
  );
}

/* the tray menu speaks the app's language too */
const trayLabels = (_: Lang, t: T) => { if (inTauri) void native('set_tray_labels', { labels: [t('trayQuick'), t('traySave'), t('trayLock'), t('trayQuit')] }).catch(() => {}); };

function TitleBar() {
  if (!inTauri) return null;
  return (
    <div className="titlebar" data-tauri-drag-region>
      <span className="tb-title" data-tauri-drag-region><Logo size={16} />Open Password</span>
      <div className="tb-buttons">
        <button className="tb-btn" aria-label="Minimize" onClick={() => void windowAction('minimize')}>
          <svg width="10" height="10" viewBox="0 0 10 10"><path d="M1 5h8" stroke="currentColor" strokeWidth="1.2" /></svg>
        </button>
        <button className="tb-btn" aria-label="Maximize" onClick={() => void windowAction('maximize')}>
          <svg width="10" height="10" viewBox="0 0 10 10"><rect x="1.5" y="1.5" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.2" /></svg>
        </button>
        <button className="tb-btn close" aria-label="Close" onClick={() => void windowAction('close')}>
          <svg width="10" height="10" viewBox="0 0 10 10"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.2" /></svg>
        </button>
      </div>
    </div>
  );
}

function Screens({ mode }: { mode: ViewMode }) {
  const [engine, setEngine] = useState<Engine | null>(null);
  const [records, setRecords] = useState<VaultRecord[]>([]);
  const [session, setSession] = useState<OpenVault | null>(null);
  const [syncRevision, setSyncRevision] = useState(0);
  const [syncState, setSyncState] = useState<SyncState>('synced');
  // site icons: fill in what is missing after unlock, after a sync and after edits
  useEffect(() => {
    if (!session) return;
    let timer = 0;
    const later = (ms: number) => { window.clearTimeout(timer); timer = window.setTimeout(() => void fillSiteIcons(session.vault).then((n) => { if (n) setSyncRevision((r) => r + 1); }), ms); };
    later(2_000);
    const off = session.vault.onChange(() => later(4_000));
    return () => { window.clearTimeout(timer); off(); };
  }, [session, syncRevision]);
  useEffect(() => {
    if (!session || session.config.kind === 'local') return;
    const task = startAutoSync(session.vault, setSyncState, () => setSyncRevision(n => n + 1));
    window.addEventListener('online', task.request);
    window.addEventListener('focus', task.request);
    return () => { task.stop(); window.removeEventListener('online', task.request); window.removeEventListener('focus', task.request); };
  }, [session]);
  /** The newly connected vault that has come down, or was opened without */
  const [settled, setSettled] = useState<OpenVault | null>(null);
  const [adding, setAdding] = useState(false);
  const [pick, setPick] = useState<string | undefined>();

  useEffect(() => {
    void nativeFetch().then((f) => {
      const e = new Engine(new LocalStore(), f);
      setEngine(e);
      void e.list().then((list) => { setRecords(list); if (!list.length) setAdding(true); });
    });
  }, []);

  const lock = useCallback(() => setSession((s) => { s?.vault.lock(); return null; }), []);

  useEffect(() => {
    if (!session) return;
    const ms = autoLockMinutes() * 60 * 1000;
    if (ms <= 0) return;
    let t = window.setTimeout(lock, ms);
    const reset = () => { window.clearTimeout(t); t = window.setTimeout(lock, ms); };
    const evs = ['pointerdown', 'keydown', 'wheel'] as const;
    evs.forEach((ev) => window.addEventListener(ev, reset, { passive: true }));
    return () => { window.clearTimeout(t); evs.forEach((ev) => window.removeEventListener(ev, reset)); };
  }, [session, lock]);

  useEffect(() => {
    let disposed = false;
    let off = () => {};
    void onLockRequested(lock).then(unlisten => { if (disposed) unlisten(); else off = unlisten; });
    return () => { disposed = true; off(); };
  }, [lock]);

  useEffect(() => {
    if (!inTauri) return;
    if (!session) { void setDesktopSession(null); return; }
    let cancelled = false;
    void exportRawKey(session.vault.key).then(raw => { if (!cancelled) void setDesktopSession(raw); }).catch(() => {});
    return () => { cancelled = true; };
  }, [session]);

  if (!engine) return <div className="center muted">{tNow('loading')}</div>;
  if (adding || !records.length) {
    return <AddVault engine={engine} canCancel={records.length > 0} onCancel={() => setAdding(false)} onDone={async (s) => { setRecords(await engine.list()); setAdding(false); setSession(s); }} />;
  }
  if (!session) return <Unlock key={pick} engine={engine} records={records} initialId={pick} mini onOpen={setSession} onAdd={() => setAdding(true)} />;
  if (session.firstSync && settled !== session) return <FirstSync key={session.record.id} engine={engine} session={session} onDone={() => setSettled(session)} />;
  if (mode === 'save') return <QuickSave syncState={session.config.kind === 'local' ? undefined : syncState} vault={session.vault} name={session.record.name} />;
  const onShare = session.config.kind === 'local' && inTauri ? async () => {
    const status = await serverStatus();
    if (!status?.url) throw new Error(tNow('syncServerNotRunning'));
    const next = await engine.shareLocal(session, { kind: 'desktop', url: status.url, token: status.token });
    session.vault.lock();
    setSession(next);
    setRecords(await engine.list());
  } : undefined;
  const onRemoveVault = async () => {
    await engine.remove(session.record.id);
    session.vault.lock();
    setSession(null);
    setRecords(await engine.list());
  };
  const vaults = { records, onAdd: () => { lock(); setAdding(true); }, onSwitch: (id: string) => { setPick(id); lock(); } };
  const linkCode = session.config.kind !== 'local' ? async (password: string) => {
    await engine.open(session.record, password, { sync: false }); // checks the master password
    return createLinkCode(password, { name: session.record.name, storage: await linkStorage(session.config) });
  } : undefined;
  return <Mini syncState={session.config.kind === 'local' ? undefined : syncState} session={session} vaults={vaults} onLock={lock} onShare={onShare} onRemoveVault={onRemoveVault} {...(linkCode ? { linkCode } : {})} />;
}

/* ================================================================ lock & setup */

function Unlock({ engine, records, initialId, mini, onOpen, onAdd }: { engine: Engine; records: VaultRecord[]; initialId?: string; mini: boolean; onOpen: (s: OpenVault) => void; onAdd: () => void }) {
  const [id, setId] = useState(records.some((r) => r.id === initialId) ? initialId! : records[0]!.id);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const rec = records.find((r) => r.id === id)!;
  const t = useT();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { onOpen(await engine.open(rec, pw, { leaveFirstSync: true })); }
    catch (x) { setErr(errText(x)); setPw(''); }
    finally { setBusy(false); }
  };
  return (
    <div className={`center lockbg ${mini ? 'is-mini' : ''}`}>
      <form className="lock" onSubmit={(e) => void submit(e)}>
        <div className="lock-mark"><Logo size={mini ? 44 : 64} /></div>
        <h1>{t('unlock')}</h1>
        {records.length > 1 ? (
          <div className="chips">
            {records.map((r, i) => (
              <button type="button" key={r.id} className={`chip ${r.id === id ? 'on' : ''}`} onClick={() => setId(r.id)}>
                <i className={`vdot v${i % 6}`} />{r.name}
              </button>
            ))}
          </div>
        ) : <p className="muted">{rec.name} · {rec.label}</p>}
        <div className="pwfield">
          <ILock size={16} />
          <input type="password" autoFocus placeholder={t('masterPassword')} value={pw} onChange={(e) => setPw(e.target.value)} />
          <button className="go" disabled={!pw || busy} aria-label={t('unlock')}>{busy ? <span className="spin" /> : '→'}</button>
        </div>
        {err && <p className="err">{err}</p>}
        <button type="button" className="link" onClick={onAdd}>{t('addAnotherVault')}</button>
      </form>
    </div>
  );
}

const kindsFor = (t: ReturnType<typeof useT>): { kind: StorageConfig['kind']; title: string; sub: string; icon: ReactNode }[] => [
  { kind: 'desktop', title: t('kindFolder'), sub: t('kindFolderSub'), icon: <IFolder size={20} /> },
  { kind: 'github', title: 'GitHub', sub: t('kindGithubSub'), icon: <IGlobe size={20} /> },
  { kind: 'gitlab', title: 'GitLab', sub: t('kindGitlabSub'), icon: <IGlobe size={20} /> },
  { kind: 'webdav', title: 'WebDAV', sub: t('kindWebdavSub'), icon: <IGlobe size={20} /> },
  { kind: 'local', title: t('kindLocal'), sub: t('kindLocalSub'), icon: <ILock size={20} /> },
];

function AddVault({ engine, canCancel, onCancel, onDone }: { engine: Engine; canCancel: boolean; onCancel: () => void; onDone: (s: OpenVault) => void }) {
  const t = useT();
  const [mode, setMode] = useState<'create' | 'connect' | 'link'>('create');
  const [kind, setKind] = useState<StorageConfig['kind']>(inTauri ? 'desktop' : 'local');
  const [f, setF] = useState<Record<string, string>>({ name: t('defaultVaultName'), branch: 'main', baseUrl: 'https://gitlab.com' });
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [folder, setFolder] = useState<ServerStatus | null>(null);
  useEffect(() => { void serverStatus().then((s) => { setFolder(s); if (s?.has_vault) setMode('connect'); }); }, []);
  const chooseFolder = async () => {
    setErr('');
    try { const st = await pickVaultFolder(); if (st) { setFolder(st); setMode(st.has_vault ? 'connect' : 'create'); } }
    catch (x) { setErr(errText(x)); }
  };
  const set = (k: string) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const cfg = (): StorageConfig => {
    switch (kind) {
      case 'local': return { kind };
      case 'github': return { kind, repo: f.repo ?? '', token: f.token ?? '', branch: f.branch || 'main' };
      case 'gitlab': return { kind, baseUrl: f.baseUrl || 'https://gitlab.com', project: f.project ?? '', token: f.token ?? '', branch: f.branch || 'main' };
      case 'webdav': return { kind, url: f.url ?? '', username: f.user ?? '', password: f.pass ?? '' };
      case 'desktop': return { kind, url: folder?.url ?? 'http://127.0.0.1:43110', token: folder?.token ?? '' };
    }
  };
  const strength = passwordStrength(pw);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'link') return; // the link code fields have their own button
    setErr('');
    if (mode === 'create' && pw !== pw2) { setErr(t('passwordsDontMatch')); return; }
    setBusy(true);
    try {
      let currentFolder = folder;
      if (kind === 'desktop' && inTauri && !currentFolder?.url) {
        currentFolder = await setServerEnabled(true);
        setFolder(currentFolder);
      }
      const config: StorageConfig = kind === 'desktop'
        ? { kind: 'desktop', url: currentFolder?.url ?? 'http://127.0.0.1:43110', token: currentFolder?.token ?? '' }
        : cfg();
      onDone(await engine.add(f.name ?? '', pw, config, mode, { leaveFirstSync: true }));
    }
    catch (x) { setErr(errText(x)); }
    finally { setBusy(false); }
  };
  const kinds = kindsFor(t).filter((k) => (mode === 'create' || k.kind !== 'local') && (inTauri || k.kind !== 'desktop'));
  return (
    <div className="setup">
      <div className="setup-head">
        <div className="setup-brand">
          <Logo size={34} />
          <div className="grow">
            <h1>{mode === 'create' ? t('createYourVault') : t('connectAVault')}</h1>
            <small>{t('encryptedBeforeSaving')}</small>
          </div>
          {canCancel && <button type="button" className="iconbtn" aria-label={t('back')} onClick={onCancel}><IBack size={18} /></button>}
        </div>
        <div className="seg">
          <button type="button" className={mode === 'create' ? 'on' : ''} onClick={() => setMode('create')}>{t('newVault')}</button>
          <button type="button" className={mode === 'connect' ? 'on' : ''} onClick={() => setMode('connect')}>{t('existingVault')}</button>
          <button type="button" className={mode === 'link' ? 'on' : ''} onClick={() => setMode('link')}>{t('linkCode')}</button>
        </div>
      </div>
      {mode === 'link' ? (
        <form className="setup-form" onSubmit={(e) => e.preventDefault()}>
          <LinkCodeFields onReady={async (p, password) => {
            const taken = new Set((await engine.list()).map((r) => r.name.toLowerCase()));
            const name = p.name && !taken.has(p.name.toLowerCase()) ? p.name : (f.name ?? '');
            onDone(await engine.add(name, password, p.storage, 'connect', { leaveFirstSync: true }));
          }} />
        </form>
      ) : (
      <form className="setup-form" onSubmit={(e) => void submit(e)}>
        <label className="lbl">{t('name')}<input className="field" value={f.name} onChange={set('name')} /></label>
        <div className="lbl">{t('whereItLives')}</div>
        <div className="kinds">
          {kinds.map((k) => (
            <button type="button" key={k.kind} className={`kind ${kind === k.kind ? 'on' : ''}`} onClick={() => setKind(k.kind)}>
              <span className="kind-ico">{k.icon}</span>
              <span><b>{k.title}</b><small>{k.sub}</small></span>
            </button>
          ))}
        </div>
        {kind === 'desktop' && (
          <div className="folderbox">
            <IFolder size={20} />
            <div className="grow">
              <b>{folder?.dir ?? '…'}</b>
              <small className="muted">{folder?.has_vault ? t('folderHasVault') : t('folderEmpty')}</small>
            </div>
            <button type="button" className="btn ghost sm" onClick={() => void chooseFolder()}>{t('change')}</button>
          </div>
        )}
        {kind === 'github' && <><Field label={t('repository')} ph="user/vault" v={f.repo} on={set('repo')} /><Field label={t('accessToken')} ph="github_pat_…" secret v={f.token} on={set('token')} /><Field label={t('branch')} v={f.branch} on={set('branch')} /></>}
        {kind === 'gitlab' && <><Field label={t('server')} v={f.baseUrl} on={set('baseUrl')} /><Field label={t('project')} ph="group/vault" v={f.project} on={set('project')} /><Field label={t('accessToken')} secret v={f.token} on={set('token')} /><Field label={t('branch')} v={f.branch} on={set('branch')} /></>}
        {kind === 'webdav' && <><Field label={t('folderUrl')} ph="https://cloud.example.com/remote.php/dav/files/me/OpenPassword/" v={f.url} on={set('url')} /><Field label={t('username')} v={f.user} on={set('user')} /><Field label={t('password')} secret v={f.pass} on={set('pass')} /></>}
        <label className="lbl">{t('masterPassword')}<SecretInput value={pw} onChange={setPw} /></label>
        {mode === 'create' && (
          <>
            <div className={`meter s${strength.score}`}><i /><i /><i /><i /></div>
            <label className="lbl">{t('repeatMasterPassword')}<SecretInput value={pw2} onChange={setPw2} /></label>
            <p className="muted small">{t('cannotRecover')}</p>
          </>
        )}
        {err && <p className="err">{err}</p>}
        <button className="btn primary lg" disabled={busy || !pw}>{busy ? t('working') : mode === 'create' ? t('createVault') : t('connect')}</button>
      </form>
      )}
    </div>
  );
}

function Field({ label, v, on, ph, secret }: { label: string; v?: string; on: (e: { target: { value: string } }) => void; ph?: string; secret?: boolean }) {
  if (secret) return <label className="lbl">{label}<SecretInput value={v ?? ''} onChange={(x) => on({ target: { value: x } })} placeholder={ph} /></label>;
  return <label className="lbl">{label}<input className="field" placeholder={ph} value={v ?? ''} onChange={on} spellCheck={false} autoComplete="off" /></label>;
}

/** Pill field with the show/hide button inside, as in the phone app. */
function SecretInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [show, setShow] = useState(false);
  const t = useT();
  return (
    <div className="fbox">
      <input type={show ? 'text' : 'password'} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} autoComplete="off" />
      <button type="button" className="fbtn" onClick={() => setShow((x) => !x)} title={show ? t('hide') : t('show')}><IEye size={18} off={show} /></button>
    </div>
  );
}

/* ================================================================ workspace */

function useToast(): [string, (t: string) => void] {
  const [toast, setToast] = useState('');
  const t = useRef(0);
  return [toast, (msg: string) => { setToast(msg); window.clearTimeout(t.current); t.current = window.setTimeout(() => setToast(''), 2200); }];
}

function Workspace({ engine, session, records, onLock, onRecords, onShare, syncRevision, syncState }: { syncRevision: number; syncState?: SyncState; onShare?: () => Promise<void>; engine: Engine; session: OpenVault; records: VaultRecord[]; onLock: () => void; onRecords: () => Promise<void> }) {
  const v = session.vault;
  const [rev, setRev] = useState(0);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [pane, setPane] = useState<Pane>({ kind: 'none' });
  const [syncing, setSyncing] = useState(false);
  const [toast, say] = useToast();
  const bump = () => setRev((n) => n + 1);
  const searchRef = useRef<HTMLInputElement>(null);
  const remote = session.config.kind !== 'local';

  const entries = useMemo(() => {
    const base = filter === 'trash' ? v.listTrash() : q ? v.search(q) : v.list();
    return byFilter(base, filter).slice().sort((a, b) => a.title.localeCompare(b.title));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, q, filter, rev, syncRevision]);

  const sync = async (quiet = false) => {
    if (!remote) return;
    setSyncing(true);
    try { const r = await v.sync(); bump(); if (!quiet) say(`Synced · ${r.pulled.length} in, ${r.pushed.length} out`); }
    catch (e) { if (!quiet) say(errText(e)); }
    finally { setSyncing(false); }
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const m = e.ctrlKey || e.metaKey;
      if (m && e.key.toLowerCase() === 'f') { e.preventDefault(); searchRef.current?.focus(); }
      if (m && e.key.toLowerCase() === 'n') { e.preventDefault(); setPane({ kind: 'edit', id: null }); }
      if (m && e.key.toLowerCase() === 'l') { e.preventDefault(); onLock(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  const after = (msg: string, next: Pane) => { bump(); setPane(next); say(msg); };
  const merge: Merge = async (keep, others) => { await v.merge(keep.id, others.map((e) => e.id)); moveUsed(keep.id, others.map((e) => e.id)); after(tNow('merged'), pane.kind === 'view' ? { kind: 'view', id: keep.id } : pane); };
  const currentId = pane.kind === 'view' ? pane.id : pane.kind === 'edit' ? pane.id : null;
  const current = currentId ? v.get(currentId as never) : undefined;
  const idx = records.findIndex((r) => r.id === session.record.id);
  const tool = ['generator', 'health', 'settings'].includes(pane.kind);
  const pick = (f: Filter) => { setFilter(f); setPane({ kind: 'none' }); };

  return (
    <div className="ws">
      <aside className="side">
        {syncState && <SyncBadge state={syncState} />}
        <button className="vaultcard" onClick={onLock} title="Lock and switch vault">
          <span className={`vaultdot v${idx % 6}`}><IKey size={16} /></span>
          <span className="grow"><b>{session.record.name}</b><small>{describeStorage(session.config)}</small></span>
        </button>
        <nav className="nav">
          <NavBtn icon={<IKey size={17} />} on={!tool && filter === 'all'} count={v.list().length} onClick={() => pick('all')}>All items</NavBtn>
          <NavBtn icon={<IStar size={17} />} on={!tool && filter === 'favorites'} onClick={() => pick('favorites')}>Favorites</NavBtn>
          <NavBtn icon={<IClock size={17} />} on={!tool && filter === 'totp'} count={v.list().filter((e) => e.totp).length} onClick={() => pick('totp')}>2FA codes</NavBtn>
          <NavBtn icon={<ITrash size={17} />} on={!tool && filter === 'trash'} count={v.listTrash().length} onClick={() => pick('trash')}>Trash</NavBtn>
          <span className="navlabel">Tools</span>
          <NavBtn icon={<IWand size={17} />} on={pane.kind === 'generator'} onClick={() => setPane({ kind: 'generator' })}>Generator</NavBtn>
          <NavBtn icon={<IShield size={17} />} on={pane.kind === 'health'} onClick={() => setPane({ kind: 'health' })}>Password health</NavBtn>
          <NavBtn icon={<IGear size={17} />} on={pane.kind === 'settings'} onClick={() => setPane({ kind: 'settings' })}>Settings</NavBtn>
        </nav>
        <div className="side-foot">
          <button className="sidebtn" onClick={() => void native('open_quick_save')}><IPlus size={16}/>Quick save<kbd>Ctrl ⇧ S</kbd></button>
          {remote && <button className="sidebtn" onClick={() => void sync()} disabled={syncing}><ISync size={16} />{syncing ? 'Syncing…' : 'Sync now'}</button>}
          <button className="sidebtn" onClick={onLock}><ILock size={16} />Lock<kbd>Ctrl L</kbd></button>
        </div>
      </aside>

      <section className="list">
        <div className="list-head">
          <label className="search"><input ref={searchRef} placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /><ISearch size={17} /></label>
        </div>
        <div className="list-title">{filter === 'all' ? 'All items' : filter === 'favorites' ? 'Favorites' : filter === 'totp' ? '2FA codes' : 'Trash'} <em>{entries.length}</em></div>
        <div className="rows">
          {entries.length === 0 && <p className="muted center-text">{filter === 'trash' ? 'The trash is empty.' : q ? 'Nothing matches.' : 'No items yet. Press Ctrl+N.'}</p>}
          {entries.map((e) => (
            <button key={e.id} className={`item ${currentId === e.id ? 'on' : ''}`} onClick={() => setPane({ kind: 'view', id: e.id })}>
              <Avatar title={e.title} url={e.urls[0]} icon={e.icon} />
              <span className="item-text"><b>{e.title}</b><small>{e.username || e.email || e.urls[0] || 'No username'}</small></span>
              {e.totp && filter !== 'trash' && <TotpChip entry={e} onCopy={(c) => void copyText(c).then(() => say('2FA code copied'), (x) => say(errText(x)))} />}
              {e.favorite && <span className="star"><IStar size={14} filled /></span>}
            </button>
          ))}
        </div>
        <button className="fab" onClick={() => setPane({ kind: 'edit', id: null })} title="New item (Ctrl+N)"><IPlus size={20} />New item</button>
      </section>

      <section className="detail">
        {pane.kind === 'none' && (
          <div className="empty">
            <div className="empty-mark"><Logo size={56} /></div>
            <h3>Your vault is open</h3>
            <p className="muted">Pick an item on the left, or add a new one.</p>
            <button className="btn primary" onClick={() => setPane({ kind: 'edit', id: null })}><IPlus size={16} />New item</button>
          </div>
        )}
        {pane.kind === 'view' && current && (
          <Detail
            entry={current}
            trashed={filter === 'trash'}
            siblings={v.list()}
            onMerge={merge}
            onEdit={() => setPane({ kind: 'edit', id: current.id })}
            onCopy={async (t, what) => { await copyText(t); say(`${what} copied · cleared in 30 s`); }}
            onFav={async () => { await v.update(current.id, { ...current, favorite: !current.favorite }); after(current.favorite ? 'Removed from favorites' : 'Added to favorites', pane); }}
            onTrash={async () => { await v.trash(current.id); after('Moved to trash', { kind: 'none' }); }}
            onRestore={async () => { await v.restore(current.id); after('Restored', { kind: 'view', id: current.id }); }}
            onPurge={async () => { if (confirm('Delete forever? This cannot be undone.')) { await v.remove(current.id); after('Deleted', { kind: 'none' }); } }}
          />
        )}
        {pane.kind === 'edit' && (
          <Editor
            entry={current}
            onCancel={() => setPane(current ? { kind: 'view', id: current.id } : { kind: 'none' })}
            onSave={async (input) => { const saved = current ? await v.update(current.id, input) : await v.add(input); after(current ? 'Saved' : 'Added', { kind: 'view', id: saved.id }); }}
          />
        )}
        {pane.kind === 'generator' && <Generator onCopy={async (t) => { await copyText(t); say('Password copied · cleared in 30 s'); }} />}
        {pane.kind === 'health' && <Health entries={v.list()} onMerge={merge} onOpen={(id) => setPane({ kind: 'view', id })} />}
        {pane.kind === 'settings' && (
          <Settings
            entries={v.list()}
            onMerge={merge}
            onCopy={async (t) => { await copyText(t, 120_000); say('Copied'); }}
            onRemoveVault={async () => { if (confirm(`Remove "${session.record.name}" from this app? Its files in storage stay.`)) { await engine.remove(session.record.id); onLock(); await onRecords(); } }}
            onShare={onShare}
            onImport={async (items) => { for (const it of items) await v.add(it); bump(); }}
            current={session.record}
            vaults={{ records, onAdd: onLock, onSwitch: onLock }}
            {...(session.config.kind !== 'local' ? {
              linkCode: async (password: string) => {
                await engine.open(session.record, password, { sync: false }); // checks the master password
                return createLinkCode(password, { name: session.record.name, storage: await linkStorage(session.config) });
              },
            } : {})}
          />
        )}
      </section>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function NavBtn({ icon, on, onClick, count, children }: { icon: ReactNode; on: boolean; onClick: () => void; count?: number; children: ReactNode }) {
  return <button className={`navbtn ${on ? 'on' : ''}`} onClick={onClick}>{icon}<span className="grow">{children}</span>{count !== undefined && <em>{count}</em>}</button>;
}

/* ================================================================ detail */

function hostOf(u: string): string {
  try { return new URL(u.includes('://') ? u : `https://${u}`).host; } catch { return u; }
}

function Detail({ entry, trashed, siblings, onMerge, onEdit, onCopy, onFav, onTrash, onRestore, onPurge, compact }: {
  entry: VaultEntry; trashed: boolean; siblings: VaultEntry[]; onMerge: Merge; onEdit?: () => void; onCopy: (t: string, what: string) => void; onFav?: () => void; onTrash?: () => void; onRestore?: () => void; onPurge?: () => void; compact?: boolean;
}) {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(false), [entry.id]);
  const strength = passwordStrength(entry.password);
  const t = useT();
  return (
    <div className={`pane ${compact ? 'compact' : ''}`}>
      {!compact && (
        <div className="hero">
          <Avatar title={entry.title} url={entry.urls[0]} icon={entry.icon} big />
          <div className="grow">
            <h2>{entry.title}</h2>
            <p className="muted small">{entry.urls[0] ? hostOf(entry.urls[0]) : t('noWebsite')}</p>
          </div>
          {!trashed && onFav && <button className={`iconbtn ${entry.favorite ? 'fav' : ''}`} onClick={onFav} title={t('favorite')}><IStar size={18} filled={entry.favorite} /></button>}
          {!trashed && onEdit && <button className="btn primary sm" onClick={onEdit}><IEdit size={15} />{t('edit')}</button>}
        </div>
      )}
      <div className="group">
        {entry.username && <Row k={t('username')} v={entry.username} onCopy={() => onCopy(entry.username, t('username'))} />}
        {entry.email && <Row k={t('email')} v={entry.email} onCopy={() => onCopy(entry.email!, t('email'))} />}
        {entry.password && (
          <Row k={t('password')} v={show ? entry.password : '••••••••••••'} mono onCopy={() => { markUsed(entry.id); onCopy(entry.password, t('password')); }}>
            <span className={`dotstr s${strength.score}`} title={strength.label} />
            <button className="iconbtn sm" onClick={() => setShow((s) => !s)} title={show ? t('hide') : t('show')}><IEye size={16} off={show} /></button>
          </Row>
        )}
        {entry.totp && <Totp entry={entry} onCopy={(c) => { markUsed(entry.id); onCopy(c, t('twoFaCode')); }} />}
      </div>
      {entry.totp && <TotpQr key={entry.id} config={entry.totp} />}
      {entry.urls.length > 0 && <div className="group">{entry.urls.map((u) => <Row key={u} k={t('website')} v={u} onCopy={() => onCopy(u, t('address'))} />)}</div>}
      {!!entry.passkeys?.length && <div className="group"><Row k={t('passkeys')} v={t('passkeysSaved', { n: entry.passkeys.length })} /></div>}
      {entry.notes && <div className="group"><div className="notes">{entry.notes}</div></div>}
      {entry.tags.length > 0 && <div className="tags">{entry.tags.map((t) => <span key={t} className="tag">{t}</span>)}</div>}
      {!trashed && <MergeWith key={`merge:${entry.id}`} entry={entry} entries={siblings} icon={entryIcon} onMerge={onMerge} />}
      {!compact && (
        <div className="pane-foot">
          <span className="muted small grow">{t('updated', { date: new Date(entry.updatedAt).toLocaleString() })}</span>
          {trashed ? (<><button className="btn ghost sm" onClick={onRestore}>{t('restore')}</button><button className="btn danger sm" onClick={onPurge}>{t('deleteForever')}</button></>)
            : <button className="btn danger-ghost sm" onClick={onTrash}><ITrash size={15} />{t('moveToTrash')}</button>}
        </div>
      )}
    </div>
  );
}

function Row({ k, v, mono, onCopy, children }: { k: string; v: string; mono?: boolean; onCopy?: () => void; children?: ReactNode }) {
  const t = useT();
  return (
    <div className="kv">
      <span className="k">{k}</span>
      <span className={`v ${mono ? 'mono' : ''}`}>{v}</span>
      {children}
      {onCopy && <button className="iconbtn sm" onClick={onCopy} title={t('copy')}><ICopy size={16} /></button>}
    </div>
  );
}

/* the live code beside a login in a list: click copies it, without opening the login */
function TotpChip({ entry, onCopy }: { entry: VaultEntry; onCopy: (code: string) => void }) {
  const [now, setNow] = useState(Date.now());
  const t = useT();
  useEffect(() => { const i = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(i); }, []);
  let c: ReturnType<typeof generateTotp>;
  try { c = generateTotp(entry.totp!, now); } catch { return null; }
  const period = entry.totp!.period ?? 30;
  const C = 2 * Math.PI * 7;
  const half = Math.ceil(c.code.length / 2);
  const copyCode = (e: { stopPropagation: () => void; preventDefault: () => void }) => { e.stopPropagation(); e.preventDefault(); markUsed(entry.id); onCopy(c.code); };
  return (
    <span role="button" tabIndex={0} className={`totpchip ${c.remaining <= 5 ? 'urgent' : ''}`} title={t('copyTotp')} aria-label={t('copyTotpFor', { title: entry.title })}
      onClick={copyCode} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') copyCode(e); }}>
      <span className="mono">{c.code.slice(0, half)} {c.code.slice(half)}</span>
      <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
        <circle cx="9" cy="9" r="7" className="ring-bg" />
        <circle cx="9" cy="9" r="7" className="ring" strokeDasharray={C} strokeDashoffset={C * (1 - c.remaining / period)} transform="rotate(-90 9 9)" />
      </svg>
    </span>
  );
}

function Totp({ entry, onCopy }: { entry: VaultEntry; onCopy: (code: string) => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  const c = generateTotp(entry.totp!, now);
  const t = useT();
  const period = entry.totp!.period ?? 30;
  const C = 2 * Math.PI * 9;
  const half = Math.ceil(c.code.length / 2);
  return (
    <div className="kv">
      <span className="k">{t('twoFaCode')}</span>
      <span className="v mono code">{c.code.slice(0, half)} {c.code.slice(half)}</span>
      <svg width="26" height="26" viewBox="0 0 24 24" className={c.remaining <= 5 ? 'urgent' : ''}>
        <circle cx="12" cy="12" r="9" className="ring-bg" />
        <circle cx="12" cy="12" r="9" className="ring" strokeDasharray={C} strokeDashoffset={C * (1 - c.remaining / period)} transform="rotate(-90 12 12)" />
        <text x="12" y="15.5" textAnchor="middle" className="ring-t">{c.remaining}</text>
      </svg>
      <button className="iconbtn sm" onClick={() => onCopy(c.code)} title={t('copy')}><ICopy size={16} /></button>
    </div>
  );
}

/* ================================================================ editor */

function Editor({ entry, onCancel, onSave }: { entry?: VaultEntry; onCancel: () => void; onSave: (i: VaultEntryInput) => Promise<void> }) {
  const base: VaultEntryInput = entry ? { ...entry } : emptyEntryInput();
  const [title, setTitle] = useState(base.title);
  const [username, setUsername] = useState(base.username);
  const [email, setEmail] = useState(base.email ?? '');
  const [password, setPassword] = useState(base.password);
  const [show, setShow] = useState(!entry);
  const [urls, setUrls] = useState(base.urls.join('\n'));
  const [totp, setTotp] = useState(base.totp?.secret ?? '');
  const [notes, setNotes] = useState(base.notes);
  const [tags, setTags] = useState(base.tags.join(', '));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const t = useT();
  const strength = passwordStrength(password);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      const code = totp.trim() ? (totp.trim() === base.totp?.secret ? base.totp : parseTotpInput(totp.trim())) : undefined;
      const { totp: _drop, ...rest } = base;
      setBusy(true);
      await onSave({ ...rest, title: title.trim() || t('untitled'), username, email, password, urls: urls.split('\n').map((u) => u.trim()).filter(Boolean), notes, tags: tags.split(',').map((x) => x.trim()).filter(Boolean), ...(code ? { totp: code } : {}) });
    } catch (x) { setErr(errText(x)); setBusy(false); }
  };
  const firstUrl = urls.split(/\r?\n/)[0]?.trim();
  return (
    <form className="pane" onSubmit={(e) => void submit(e)}>
      <div className="hero">
        <Avatar title={title || '?'} url={firstUrl} icon={entry && siteHost(entry.urls[0]) === siteHost(firstUrl) ? entry.icon : undefined} big />
        <input className="titleinput grow" autoFocus placeholder={t('title')} value={title} onChange={(e) => setTitle(e.target.value)} />
        <button type="button" className="btn ghost sm" onClick={onCancel}>{t('cancel')}</button>
        <button className="btn primary sm" disabled={busy}>{busy ? t('saving') : t('save')}</button>
      </div>
      <div className="card2">
        <div className="two">
          <label className="lbl">{t('username')}<input className="field" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" /></label>
          <label className="lbl">{t('email')}<input className="field" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" /></label>
        </div>
        <label className="lbl">{t('password')}
          <div className="fbox">
            <input className="mono" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
            <button type="button" className="fbtn" onClick={() => setShow((s) => !s)} title={show ? t('hide') : t('show')}><IEye size={18} off={show} /></button>
            <button type="button" className="fbtn" onClick={() => { setPassword(generatePassword(DEFAULT_PASSWORD_OPTIONS)); setShow(true); }} title={t('generate')}><IWand size={18} /></button>
          </div>
        </label>
        {password && <div className={`meter s${strength.score}`}><i /><i /><i /><i /></div>}
      </div>
      <div className="card2">
        <label className="lbl">{t('websites')}<textarea className="field" rows={2} placeholder={t('onePerLine')} value={urls} onChange={(e) => setUrls(e.target.value)} /></label>
        <ScreenQrCapture onValue={setTotp} onError={setErr} />
        <label className="lbl">{t('twoFaSecret')}<input className="field mono" placeholder={t('twoFaSecretPh')} type="password" value={totp} onChange={(e) => setTotp(e.target.value)} autoComplete="off" /></label>
      </div>
      <div className="card2">
        <label className="lbl">{t('notes')}<textarea className="field" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <label className="lbl">{t('tags')}<input className="field" placeholder={t('commaSeparated')} value={tags} onChange={(e) => setTags(e.target.value)} /></label>
      </div>
      {err && <p className="err">{err}</p>}
    </form>
  );
}

/* ================================================================ tools */

function Generator({ onCopy }: { onCopy: (t: string) => void }) {
  const [o, setO] = useState<PasswordOptions>({ ...DEFAULT_PASSWORD_OPTIONS, length: 20 });
  const [pw, setPw] = useState(() => generatePassword(o));
  const regen = (next: PasswordOptions) => { setO(next); setPw(generatePassword(next)); };
  const s = passwordStrength(pw);
  const t = useT();
  const opts: [keyof PasswordOptions, string][] = [['uppercase', t('uppercase')], ['lowercase', t('lowercase')], ['digits', t('digits')], ['symbols', t('symbols')]];
  return (
    <div className="pane">
      <div className="hero"><h2 className="grow">{t('passwordGenerator')}</h2></div>
      <div className="gencard">
        <div className="genout mono">{pw}</div>
        <div className={`meter s${s.score}`}><i /><i /><i /><i /></div>
        <div className="genbtns">
          <button className="btn primary" onClick={() => onCopy(pw)}><ICopy size={16} />{t('copy')}</button>
          <button className="btn ghost" onClick={() => regen(o)}><ISync size={16} />{t('regenerate')}</button>
        </div>
      </div>
      <div className="group">
        <div className="kv"><span className="grow kvt">{t('length')}</span><b className="num lenval">{o.length}</b></div>
        <div className="kv"><input type="range" min={8} max={64} value={o.length} onChange={(e) => regen({ ...o, length: Number(e.target.value) })} /></div>
      </div>
      <div className="group">
        {opts.map(([k, label]) => (
          <div className="kv" key={k}><span className="grow kvt">{label}</span><Toggle on={!!o[k]} onChange={(val) => regen({ ...o, [k]: val })} /></div>
        ))}
      </div>
    </div>
  );
}

function Health({ entries, onMerge, onOpen }: { entries: VaultEntry[]; onMerge: Merge; onOpen: (id: string) => void }) {
  const h = useMemo(() => analyzeVaultHealth(entries), [entries]);
  const t = useT();
  const list = (title: string, items: VaultEntry[]) => items.length > 0 && (
    <div className="group"><div className="ghead">{title} <em>{items.length}</em></div>
      {items.map((e) => <button key={e.id} className="item flat" onClick={() => onOpen(e.id)}><Avatar title={e.title} url={e.urls[0]} icon={e.icon} /><span className="item-text"><b>{e.title}</b><small>{e.username || e.email}</small></span></button>)}
    </div>
  );
  return (
    <div className="pane">
      <div className="hero"><span className="heroico"><IShield size={22} /></span><h2 className="grow">{t('passwordHealth')}</h2><span className="score num">{h.score}<small>/100</small></span></div>
      <Duplicates entries={entries} icon={entryIcon} onMerge={onMerge} />
      {list(t('weak'), h.weak.map((w) => w.entry))}
      {list(t('reused'), h.reused.flatMap((g) => g.entries))}
      {list(t('missingTotp'), [...h.missingTotp])}
      {!h.weak.length && !h.reused.length && !h.missingTotp.length && <p className="muted">{t('allGood')}</p>}
    </div>
  );
}

/* ================================================================ settings */

type Vaults = { records: VaultRecord[]; onAdd: () => void; onSwitch: (id: string) => void };

function Settings({ entries, onMerge, onCopy, onRemoveVault, current, vaults, onShare, onImport, linkCode }: { entries: VaultEntry[]; onMerge: Merge; linkCode?: (password: string) => Promise<string>; onShare?: () => Promise<void>; onCopy: (t: string) => void; onRemoveVault: () => void; current: VaultRecord; vaults: Vaults; onImport: (items: VaultEntryInput[]) => Promise<void> }) {
  const { t, pref, setPref } = useI18n();
  const [st, setSt] = useState<ServerStatus | null>(null);
  const [showKey, setShowKey] = useState(false);
  const [auto, setAuto] = useState(false);
  const [lockMin, setLockMin] = useState(autoLockMinutes());
  const [icons, setIcons] = useState(siteIconsEnabled());
  const [sharing, setSharing] = useState(false);
  const [serverBusy, setServerBusy] = useState(false);
  const [err, setErr] = useState('');
  const [version, setVersion] = useState('');
  const [importMsg, setImportMsg] = useState('');
  const [importing, setImporting] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const suggestions = countSuggestions(entries);
  const fileRef = useRef<HTMLInputElement>(null);
  const importFile = (file: File | undefined) => void run(async () => {
    if (!file) return;
    setImportMsg('');
    setImporting(true);
    try {
      const items = await parseImportFile(new Uint8Array(await file.arrayBuffer()));
      if (!items.length) throw new Error(t('importEmpty'));
      await onImport(items);
      setImportMsg(t('importDone', { n: items.length, p: items.filter((i) => i.passkeys?.length).length }));
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  });
  useEffect(() => { void serverStatus().then(setSt); void autostart().then(setAuto); void appVersion().then(setVersion); }, []);
  // the folder and the sync server only matter for vaults kept on this computer
  const hasFolder = vaults.records.some((r) => r.kind === 'desktop');
  const hasLocal = vaults.records.some((r) => r.kind === 'local');
  const run = async (f: () => Promise<void>) => { setErr(''); try { await f(); } catch (x) { setErr(errText(x)); } };
  const keys = <kbd>Ctrl / ⌘ + Shift + S</kbd>;
  const [before, after] = t('quickSaveHelp').split('{keys}');
  return (
    <div className="pane">
      <div className="hero"><span className="heroico"><IGear size={22} /></span><h2 className="grow">{t('settings')}</h2></div>

      {onShare && <div className="share-vault-card"><b>{t('connectToExtension')}</b><p className="muted small">{t('connectToExtensionSub')}</p><button className="btn primary" disabled={sharing || !st?.url} onClick={() => void run(async () => { setSharing(true); try { await onShare(); setSt(await serverStatus()); } finally { setSharing(false); } })}>{sharing ? t('enabling') : t('shareVault')}</button></div>}
      <div className="quick-save-help"><b>{t('quickSaveTitle')}</b><p className="muted small">{before}{keys}{after}</p>{st?.quick_save_shortcut === false && <p className="err small">{t('shortcutUnavailable')}</p>}<button className="btn ghost sm" onClick={() => void native('open_quick_save')}>{t('openQuickSave')}</button></div>

      <UpdateCard version={version} />

      <div className="group">
        <SetRow tile={['t-violet', <IKey />]} title={t('dupSuggestions')} sub={suggestions ? t('dupFound', { n: suggestions }) : t('dupNone')}>
          {suggestions > 0 && <button className="btn ghost sm" aria-expanded={reviewing} onClick={() => setReviewing((r) => !r)}>{reviewing ? t('hide') : t('dupReview')}</button>}
        </SetRow>
      </div>
      {reviewing && <Duplicates entries={entries} icon={entryIcon} onMerge={onMerge} />}

      <div className="ghead2">{t('app')}</div>
      <div className="group">
        <SetRow tile={['t-blue', <IGlobe />]} title={t('language')} sub={t('languageSub')}>
          <select className="field sel" aria-label={t('language')} value={pref} onChange={(e) => setPref(e.target.value as LangPref)}>
            <option value="auto">{t('languageAuto')}</option>
            {(Object.keys(LANGS) as (keyof typeof LANGS)[]).map((l) => <option key={l} value={l}>{LANGS[l].label}</option>)}
          </select>
        </SetRow>
        <SetRow tile={['t-green', <IPower />]} title={navigator.userAgent.includes('Windows') ? t('startWithWindows') : t('startWithSystem')} sub={t('startSub')}>
          <Toggle on={auto} disabled={!inTauri} onChange={(val) => void run(async () => setAuto(await autostart(val)))} />
        </SetRow>
        <SetRow tile={['t-orange', <ILock />]} title={t('autoLock')} sub={lockMin === 0 ? t('autoLockOff') : t('autoLockOn', { n: lockMin })}>
          <div className="row gap">
            <Toggle on={lockMin > 0} onChange={(on) => { const m = on ? 5 : 0; setLockMin(m); setAutoLockMinutes(m); }} />
            {lockMin > 0 && (
              <select className="field sel" value={lockMin} onChange={(e) => { const m = Number(e.target.value); setLockMin(m); setAutoLockMinutes(m); }}>
                {[1, 5, 15, 30, 60].map((m) => <option key={m} value={m}>{t('minutes', { n: m })}</option>)}
              </select>
            )}
          </div>
        </SetRow>
        <SetRow tile={['t-violet', <IGlobe />]} title={t('siteIcons')} sub={t('siteIconsSub')}>
          <Toggle on={icons} onChange={(on) => { setIcons(on); setSiteIconsEnabled(on); if (on) forgetIconMisses(); }} />
        </SetRow>
      </div>

      {st && (hasFolder || hasLocal) && (
        <>
          <div className="ghead2">{t('syncServerHead')}</div>
          <div className="group">
            <SetRow tile={['t-blue', <ISync />]} title={t('syncServer')} sub={st.url ? t('runningAt', { url: st.url }) : t('serverOff')}>
              <Toggle on={!!st.url} disabled={serverBusy || sharing} onChange={on => void run(async () => { setServerBusy(true); try { setSt(await setServerEnabled(on)); } finally { setServerBusy(false); } })} />
            </SetRow>
            {st.url && <SetRow title={t('serverAddress')} sub={st.url}><button className="btn ghost xs" onClick={() => onCopy(st.url!)}><ICopy size={14} />{t('copy')}</button></SetRow>}
            {st.token && <SetRow title={t('pairingKey')} sub={showKey ? st.token : `${st.token.slice(0, 6)}…`}>
              <div className="row gap">
                <button className="btn ghost xs" onClick={() => setShowKey((v) => !v)}><IEye size={14} /></button>
                <button className="btn ghost xs" onClick={() => onCopy(st.token)}><ICopy size={14} />{t('copy')}</button>
                <button className="btn ghost xs" onClick={() => void run(async () => { if (window.confirm(t('newPairingKeyConfirm'))) setSt(await setServerToken('')); })}>{t('newPairingKey')}</button>
              </div>
            </SetRow>}
            {hasFolder && <SetRow tile={['t-teal', <IFolder />]} title={t('vaultFolder')} sub={st.dir}>
              <button className="btn ghost xs" onClick={() => void run(async () => { const n = await pickVaultFolder(); if (n) setSt(n); })}><IFolder size={14} />{t('change')}</button>
            </SetRow>}
          </div>
          <p className="muted small">{t('extensionHelp')}</p>
        </>
      )}

      {linkCode && (
        <>
          <div className="ghead2">{t('linkTitle')}</div>
          <div className="group"><div className="kv" style={{ display: 'grid', gap: 10 }}><p className="muted small">{t('linkDesc')}</p><LinkDevice makeCode={linkCode} /></div></div>
        </>
      )}

      <div className="ghead2">{t('vaults')}</div>
      <div className="group">
        {vaults.records.map((r, i) => (
          <SetRow key={r.id} tile={['t-violet', <i className={`vdot v${i % 6}`} />]} title={r.name} sub={r.label}>
            {r.id === current.id ? <span className="muted small">{t('openNow')}</span> : <button className="btn ghost xs" onClick={() => vaults.onSwitch(r.id)}>{t('switchVault')}</button>}
          </SetRow>
        ))}
        <div className="kv"><button className="btn ghost sm" onClick={vaults.onAdd}><IPlus size={15} />{t('addVault')}</button></div>
      </div>

      <div className="ghead2">{t('importHead')}</div>
      <div className="group">
        <SetRow tile={['t-teal', <IFolder />]} title={t('importTitle')} sub={importMsg || t('importSub')}>
          <input ref={fileRef} type="file" hidden accept=".csv,.json,.xml,.1pux,.zip,.passkey" onChange={(e) => importFile(e.target.files?.[0])} />
          <button className="btn ghost xs" disabled={importing} onClick={() => fileRef.current?.click()}><IFolder size={14} />{importing ? t('importing') : t('chooseFile')}</button>
        </SetRow>
      </div>

      <div className="ghead2">{t('thisVault')}</div>
      <div className="group">
        <SetRow tile={['t-red', <ITrash />]} title={t('removeVaultTitle', { name: current.name })} sub={t('removeVaultSub')}>
          <button className="btn danger-ghost xs" onClick={onRemoveVault}>{t('remove')}</button>
        </SetRow>
      </div>
      {err && <p className="err">{err}</p>}
      <div className="row gap">
        <span className="muted small grow">Open Password {version} · MIT</span>
        {inTauri && <button className="btn ghost sm" onClick={() => void native('quit')}><IPower size={15} />{t('quit')}</button>}
      </div>
    </div>
  );
}

/* a ring that fills with the download, then spins while the update installs */
function ProgressRing({ install, size = 18 }: { install: NonNullable<Install>; size?: number }) {
  const r = 7, c = 2 * Math.PI * r;
  const p = install.phase === 'download' && install.progress !== null ? install.progress : null;
  return (
    <svg className={'pring' + (p === null ? ' spin' : '')} width={size} height={size} viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r={r} className="pring-track" />
      <circle cx="9" cy="9" r={r} className="pring-fill" strokeDasharray={c} strokeDashoffset={p === null ? c * 0.7 : c * (1 - p)} />
    </svg>
  );
}

function installLabel(t: ReturnType<typeof useT>, install: NonNullable<Install>): string {
  if (install.phase === 'install') return t('updating');
  return install.progress === null ? t('installing') : t('downloadingPct', { p: Math.round(install.progress * 100) });
}

/* the version, a check button, and the update when there is one; installs only on click */
function UpdateCard({ version }: { version: string }) {
  const t = useT();
  const u = useUpdate();
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const install = async () => {
    setErr(''); setMsg('');
    try { const r = await installUpdate(); if (r === 'opened') setMsg(t('installStarted')); }
    catch (x) { setErr(errText(x)); }
  };
  return (
    <>
      <div className="ghead2">{t('updates')}</div>
      <div className="group">
        <SetRow tile={['t-violet', <ISync />]} title={t('version', { v: version })}
          sub={u.install ? installLabel(t, u.install) : u.info ? t('updateAvailable', { v: u.info.version }) : u.checked ? t('upToDate') : ''}>
          {u.install
            ? <ProgressRing install={u.install} size={22} />
            : u.info?.url
            ? <button className="btn primary xs" onClick={() => void install()}>{t('installUpdate')}</button>
            : <button className="btn ghost xs" disabled={u.checking || !inTauri} onClick={() => void checkForUpdate()}>{u.checking ? t('checking') : t('checkForUpdates')}</button>}
        </SetRow>
        {u.info && !u.info.url && <div className="kv"><span className="muted small">{t('noInstaller')}</span></div>}
      </div>
      {(msg || err || u.error) && <p className={err || u.error ? 'err small' : 'muted small'}>{err || u.error || msg}</p>}
    </>
  );
}

/* shown above the tray panel when a newer version is out; installs right there when it can */
function UpdateBanner({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  const u = useUpdate();
  const [, force] = useState(0);
  if (u.install) {
    return (
      <div className="update-banner" role="status">
        <ProgressRing install={u.install} />
        <span className="grow"><b>{installLabel(t, u.install)}</b></span>
      </div>
    );
  }
  if (!u.info || isDismissed(u.info.version)) return null;
  const v = u.info.version;
  const url = u.info.url;
  return (
    <div className="update-banner" role="status">
      <ISync size={16} />
      <span className="grow"><b>{t('updateBanner', { v })}</b></span>
      <button className="btn primary xs" onClick={url ? () => void installUpdate().catch(onOpen) : onOpen}>{url ? t('updateNow') : t('updateBannerAction')}</button>
      <button className="iconbtn sm" aria-label={t('dismiss')} title={t('dismiss')} onClick={() => { dismiss(v); force((n) => n + 1); }}>×</button>
    </div>
  );
}

function SetRow({ title, sub, led, tile, children }: { title: string; sub: string; led?: boolean; tile?: [string, ReactNode]; children?: ReactNode }) {
  return (
    <div className="kv setrow">
      {tile && <span className={`tile ${tile[0]}`}>{tile[1]}</span>}
      {led !== undefined && <i className={`led ${led ? 'on' : ''}`} />}
      <span className="grow setting-copy"><b className="kvt">{title}</b><small className="muted">{sub}</small></span>
      {children && <div className="setting-controls">{children}</div>}
    </div>
  );
}

/* ================================================================ quick view (tray) */

function Mini({ session, vaults, onLock, onShare, onRemoveVault, syncState, linkCode }: { linkCode?: (password: string) => Promise<string>; syncState?: SyncState; session: OpenVault; vaults: Vaults; onLock: () => void; onShare?: () => Promise<void>; onRemoveVault: () => Promise<void> }) {
  const [tab, setTab] = useState<'vault' | 'generator' | 'security' | 'settings'>('vault');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sub, setSub] = useState<{ kind: 'detail'; id: string } | { kind: 'edit'; id: string | null } | null>(null);
  const [dir, setDir] = useState<'fwd' | 'back'>('fwd');
  const [rev, setRev] = useState(0);
  const [toast, say] = useToast();
  const vault = session.vault;
  const t = useT();
  const all = vault.list();
  const trashedList = vault.listTrash();
  const base = filter === 'trash' ? trashedList : query ? vault.search(query) : all;
  const entries = byFilter(base, filter).slice().sort((a, b) => a.title.localeCompare(b.title));
  const detailEntry = sub?.kind === 'detail' ? vault.get(sub.id as never) : undefined;
  const editEntry = sub?.kind === 'edit' && sub.id ? vault.get(sub.id as never) : undefined;
  const copy = async (text: string, label: string) => { try { await copyText(text); say(t('copied', { what: label })); } catch (error) { say(errText(error)); } };
  const merge: Merge = async (keep, others) => { await vault.merge(keep.id, others.map((e) => e.id)); moveUsed(keep.id, others.map((e) => e.id)); setRev((n) => n + 1); if (sub) setSub({ kind: 'detail', id: keep.id }); say(t('merged')); };
  const tabs = [['vault', t('vault'), <IKey size={21} />], ['generator', t('generate'), <IWand size={21} />], ['security', t('security'), <IShield size={21} />], ['settings', t('settings'), <IGear size={21} />]] as const;
  const switchTab = (next: typeof tab) => {
    const order = ['vault', 'generator', 'security', 'settings'];
    setDir(order.indexOf(next) >= order.indexOf(tab) ? 'fwd' : 'back');
    setTab(next);
    setSub(null);
  };
  const openDetail = (id: string) => { setDir('fwd'); setSub({ kind: 'detail', id }); };
  const openEdit = (id: string | null) => { setDir('fwd'); setTab('vault'); setSub({ kind: 'edit', id }); };
  const goBack = () => {
    setDir('back');
    if (sub?.kind === 'edit' && sub.id) setSub({ kind: 'detail', id: sub.id });
    else setSub(null);
  };
  const viewKey = `${tab}:${sub ? `${sub.kind}:${sub.id ?? 'new'}` : 'root'}`;
  return <div className="phone brand-phone">
    {syncState && <SyncBadge state={syncState} />}
    <div className="phone-top"><div><small className="mobile-kicker"><Logo size={22} /><span>OPEN PASSWORD / {session.record.name}</span></small><h1>{sub?.kind === 'edit' ? (sub.id ? t('editTitle') : t('newLogin')) : tabs.find(t => t[0] === tab)![1]}</h1></div><div className="row gap"><button className="iconbtn" aria-label={t('addLogin')} title={t('addLogin')} onClick={() => openEdit(null)}><IPlus size={18}/></button><button className="iconbtn" title={t('lockVault')} aria-label={t('lockVault')} onClick={onLock}><ILock size={18}/></button></div></div>
    {tab === 'vault' && !sub && <div className="phone-head"><label className="search"><ISearch size={17}/><input autoFocus aria-label={t('searchVault')} placeholder={t('searchVaultPh')} value={query} onChange={e => setQuery(e.target.value)}/></label><div className="chips"><button className={'chip ' + (filter === 'all' ? 'on' : '')} onClick={() => setFilter('all')}>{t('all')} · {all.length}</button><button className={'chip ' + (filter === 'favorites' ? 'on' : '')} onClick={() => setFilter('favorites')}>{t('favorites')}</button>{all.some(e => e.totp) && <button className={'chip ' + (filter === 'totp' ? 'on' : '')} onClick={() => setFilter('totp')}>2FA</button>}{trashedList.length > 0 && <button className={'chip ' + (filter === 'trash' ? 'on' : '')} onClick={() => setFilter('trash')}>{t('trash')} · {trashedList.length}</button>}</div></div>}
    {!sub && tab !== 'settings' && <UpdateBanner onOpen={() => switchTab('settings')} />}
    <div className={`phone-body slide-${dir}`} key={viewKey}>
      {tab === 'vault' && (sub?.kind === 'edit' ? (
        <>
          <button className="mobile-back" onClick={goBack}><IBack size={16}/>{t('back')}</button>
          <Editor entry={editEntry} onCancel={goBack} onSave={async (input) => {
            const saved = editEntry ? await vault.update(editEntry.id, input) : await vault.add(input);
            setRev(n => n + 1);
            setDir('back');
            setSub({ kind: 'detail', id: saved.id });
            say(editEntry ? t('saved') : t('added'));
          }} />
        </>
      ) : detailEntry ? (
        <>
          <button className="mobile-back" onClick={goBack}><IBack size={16}/>{t('allItems')}</button>
          <div className="entryhead"><Avatar title={detailEntry.title} url={detailEntry.urls[0]} icon={detailEntry.icon} big/><b>{detailEntry.title}</b></div>
          <Detail entry={detailEntry} trashed={filter === 'trash'} siblings={all} onMerge={merge} compact onCopy={(text,label) => void copy(text,label)}/>
          <div className="mini-actions">
            {filter === 'trash' ? (
              <>
                <button className="btn primary sm" onClick={async () => { await vault.restore(detailEntry.id); setRev(n => n + 1); goBack(); say(t('restored')); }}>{t('restore')}</button>
                <button className="btn danger sm" onClick={async () => { await vault.remove(detailEntry.id); setRev(n => n + 1); goBack(); say(t('deletedPermanently')); }}>{t('deleteForever')}</button>
              </>
            ) : (
              <>
                <button className="btn primary sm" onClick={() => openEdit(detailEntry.id)}><IEdit size={15}/>{t('edit')}</button>
                <button className="btn ghost sm" onClick={async () => { await vault.trash(detailEntry.id); setRev(n => n + 1); goBack(); say(t('movedToTrash')); }}><ITrash size={15}/>{t('trash')}</button>
              </>
            )}
          </div>
        </>
      ) : (
        <div className="rows" data-rev={rev}>{entries.map(e => <div className="quick-item" key={e.id}><button className="quick-item-open" onClick={() => openDetail(e.id)}><Avatar title={e.title} url={e.urls[0]} icon={e.icon}/><span><b>{e.title}</b><small>{e.username || e.email || e.urls[0] || t('login')}</small></span></button>{e.totp && filter !== 'trash' && <TotpChip entry={e} onCopy={(c) => void copy(c, t('twoFaCode'))} />}{e.password && filter !== 'trash' && !(filter === 'totp' && e.totp) && <button className="iconbtn" aria-label={t('copyPasswordFor', { title: e.title })} onClick={() => { markUsed(e.id); void copy(e.password, t('password')); }}><ICopy size={17}/></button>}</div>)}{!entries.length && <p className="center-text muted">{query ? t('noMatches') : filter === 'trash' ? t('trashEmpty') : t('noItems')}</p>}</div>
      ))}
      {tab === 'generator' && <Generator onCopy={text => void copy(text, t('password'))}/>}
      {tab === 'security' && <Health entries={all} onMerge={merge} onOpen={id => { setTab('vault'); openDetail(id); }}/>}
      {tab === 'settings' && <Settings entries={all} onMerge={merge} onImport={async (items) => { for (const it of items) await vault.add(it); setRev((r) => r + 1); }} onShare={onShare} onCopy={(text) => void copy(text, t('value'))} onRemoveVault={() => void onRemoveVault()} current={session.record} vaults={vaults} {...(linkCode ? { linkCode } : {})}/>}
    </div>
    <nav className="tabbar" aria-label={t('quickNav')}>{tabs.map(([id,label,icon]) => <button key={id} className={'tab ' + (tab === id ? 'on' : '')} aria-current={tab === id ? 'page' : undefined} onClick={() => switchTab(id)}>{icon}<span>{label}</span></button>)}</nav>
    {toast && <div className="toast" role="status">{toast}</div>}
  </div>;
}

/* ================================================================ bits */

function SyncBadge({ state }: { state: SyncState }) {
  const t = useT();
  return <span className={'sync-badge ' + state} role="status">{state === 'syncing' ? t('syncing') : state === 'retrying' ? t('syncRetrying') : t('synced')}</span>;
}

function Toggle({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} disabled={disabled} className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)}><i /></button>;
}

/* the icon the extension saved, else a bundled brand logo, else the first letter; never a request to the site */
function Avatar({ title, url, icon, big }: { title: string; url?: string | undefined; icon?: string | undefined; big?: boolean }) {
  const [broken, setBroken] = useState(false);
  if (icon && !broken && isEntryIcon(icon)) {
    return <span className={`avatar site ${big ? 'big' : ''}`}><img src={icon} alt="" draggable={false} onError={() => setBroken(true)} /></span>;
  }
  const brand = brandIcon(url);
  if (brand) {
    return <span className={`avatar brand ${big ? 'big' : ''}`} style={{ background: brand.color, color: inkOn(brand.color) }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={brand.path} fill="currentColor" /></svg></span>;
  }
  const ch = (title.trim()[0] ?? '?').toUpperCase();
  return <span className={`avatar ${big ? 'big' : ''}`}>{ch}</span>;
}

// The website's logo, rendered by scripts/gen-logo.mjs. The white tile is only for the app icon.
export function Logo({ size }: { size: number }) {
  return <img className="brand-logo" src={brandLogo} width={size} height={size} alt="" aria-hidden="true" draggable={false} />;
}
