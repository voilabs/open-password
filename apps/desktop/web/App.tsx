import { TotpQr } from './TotpQr';
import { ScreenQrCapture } from './ScreenQrCapture';
import { QuickSave } from './QuickSave';
import { startAutoSync, type SyncState } from '../src/auto-sync';
import brandLogo from './assets/logo.png';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Engine, describeStorage, type OpenVault, type VaultRecord } from '../src/engine';
import { exportRawKey } from '../../../src/core/crypto';
import { generatePassword, passwordStrength, DEFAULT_PASSWORD_OPTIONS, type PasswordOptions } from '../../../src/core/generator';
import { generateTotp, parseTotpInput } from '../../../src/core/totp';
import { analyzeVaultHealth } from '../../../src/core/health';
import { emptyEntryInput } from '../../../src/core/vault';
import type { StorageConfig, VaultEntry, VaultEntryInput } from '../../../src/core/types';
import {
  LocalStore, autoLockMinutes, autostart, copyText, inTauri, native, nativeFetch, newToken, onViewMode, onLockRequested, pickVaultFolder,
  serverStatus, setServerEnabled, setAutoLockMinutes, setCloseToTray, setDesktopSession, setServerToken, windowAction, type ServerStatus, type ViewMode,
} from './platform';
import { IBack, IClock, ICopy, IEdit, IExpand, IEye, IFolder, IGear, IGlobe, IKey, ILock, IPlus, IPower, ISearch, IShield, IStar, ISync, ITrash, IWand } from './icons';

type Filter = 'all' | 'favorites' | 'totp' | 'trash';

/* the entries one filter shows: favourites, or the logins that have a 2FA code */
const byFilter = (list: VaultEntry[], f: Filter) => (f === 'favorites' ? list.filter((e) => e.favorite) : f === 'totp' ? list.filter((e) => e.totp) : list);
type Pane = { kind: 'view'; id: string } | { kind: 'edit'; id: string | null } | { kind: 'generator' } | { kind: 'health' } | { kind: 'settings' } | { kind: 'none' };

const errText = (e: unknown): string => ((e as Error)?.name === 'WrongPasswordError' ? 'Wrong master password.' : (e as Error)?.message ?? String(e));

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
  return (
    <div ref={shell} className={`shell ${mode}`}>
      <div className="shell-body"><Screens mode={mode} /></div>
    </div>
  );
}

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
  useEffect(() => {
    if (!session || session.config.kind === 'local') return;
    const task = startAutoSync(session.vault, setSyncState, () => setSyncRevision(n => n + 1));
    window.addEventListener('online', task.request);
    window.addEventListener('focus', task.request);
    return () => { task.stop(); window.removeEventListener('online', task.request); window.removeEventListener('focus', task.request); };
  }, [session]);
  const [adding, setAdding] = useState(false);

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

  if (!engine) return <div className="center muted">Loading…</div>;
  if (adding || !records.length) {
    return <AddVault engine={engine} canCancel={records.length > 0} onCancel={() => setAdding(false)} onDone={async (s) => { setRecords(await engine.list()); setAdding(false); setSession(s); }} />;
  }
  if (!session) return <Unlock engine={engine} records={records} mini onOpen={setSession} onAdd={() => setAdding(true)} />;
  if (mode === 'save') return <QuickSave syncState={session.config.kind === 'local' ? undefined : syncState} vault={session.vault} name={session.record.name} />;
  const onShare = session.config.kind === 'local' && inTauri ? async () => {
    const status = await serverStatus();
    if (!status?.url) throw new Error('The desktop sync server is not running.');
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
  return <Mini syncState={session.config.kind === 'local' ? undefined : syncState} session={session} onLock={lock} onShare={onShare} onRemoveVault={onRemoveVault} />;
}

/* ================================================================ lock & setup */

function Unlock({ engine, records, mini, onOpen, onAdd }: { engine: Engine; records: VaultRecord[]; mini: boolean; onOpen: (s: OpenVault) => void; onAdd: () => void }) {
  const [id, setId] = useState(records[0]!.id);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const rec = records.find((r) => r.id === id)!;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setErr('');
    try { onOpen(await engine.open(rec, pw)); }
    catch (x) { setErr(errText(x)); setPw(''); }
    finally { setBusy(false); }
  };
  return (
    <div className={`center lockbg ${mini ? 'is-mini' : ''}`}>
      <form className="lock" onSubmit={(e) => void submit(e)}>
        <div className="lock-mark"><Logo size={mini ? 44 : 64} /></div>
        <h1>{mini ? 'Unlock' : 'Welcome back'}</h1>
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
          <input type="password" autoFocus placeholder="Master password" value={pw} onChange={(e) => setPw(e.target.value)} />
          <button className="go" disabled={!pw || busy} aria-label="Unlock">{busy ? <span className="spin" /> : '→'}</button>
        </div>
        {err && <p className="err">{err}</p>}
        <button type="button" className="link" onClick={onAdd}>Add another vault</button>
      </form>
    </div>
  );
}

const KINDS: { kind: StorageConfig['kind']; title: string; sub: string; icon: ReactNode }[] = [
  { kind: 'desktop', title: 'A folder', sub: 'On this PC or a USB stick. The browser extension can open it too.', icon: <IFolder size={20} /> },
  { kind: 'github', title: 'GitHub', sub: 'A private repository you own.', icon: <IGlobe size={20} /> },
  { kind: 'gitlab', title: 'GitLab', sub: 'gitlab.com or your own server.', icon: <IGlobe size={20} /> },
  { kind: 'webdav', title: 'WebDAV', sub: 'Nextcloud, Synology and others.', icon: <IGlobe size={20} /> },
  { kind: 'local', title: 'Inside this app', sub: 'Not shared with the extension or other devices.', icon: <ILock size={20} /> },
];

function AddVault({ engine, canCancel, onCancel, onDone }: { engine: Engine; canCancel: boolean; onCancel: () => void; onDone: (s: OpenVault) => void }) {
  const [mode, setMode] = useState<'create' | 'connect'>('create');
  const [kind, setKind] = useState<StorageConfig['kind']>(inTauri ? 'desktop' : 'local');
  const [f, setF] = useState<Record<string, string>>({ name: 'Personal', branch: 'main', baseUrl: 'https://gitlab.com' });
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
    setErr('');
    if (mode === 'create' && pw !== pw2) { setErr('The passwords do not match.'); return; }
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
      onDone(await engine.add(f.name ?? '', pw, config, mode));
    }
    catch (x) { setErr(errText(x)); }
    finally { setBusy(false); }
  };
  const kinds = KINDS.filter((k) => (mode === 'create' || k.kind !== 'local') && (inTauri || k.kind !== 'desktop'));
  return (
    <div className="setup">
      <div className="setup-head">
        <div className="setup-brand">
          <Logo size={34} />
          <div className="grow">
            <h1>{mode === 'create' ? 'Create your vault' : 'Connect a vault'}</h1>
            <small>Encrypted on this device before saving.</small>
          </div>
          {canCancel && <button type="button" className="iconbtn" aria-label="Back" onClick={onCancel}><IBack size={18} /></button>}
        </div>
        <div className="seg">
          <button type="button" className={mode === 'create' ? 'on' : ''} onClick={() => setMode('create')}>New vault</button>
          <button type="button" className={mode === 'connect' ? 'on' : ''} onClick={() => setMode('connect')}>Existing vault</button>
        </div>
      </div>
      <form className="setup-form" onSubmit={(e) => void submit(e)}>
        <label className="lbl">Name<input className="field" value={f.name} onChange={set('name')} /></label>
        <div className="lbl">Where it lives</div>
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
              <small className="muted">{folder?.has_vault ? 'A vault is already here: connect to it with its master password.' : 'Empty folder: a new vault will be created here.'}</small>
            </div>
            <button type="button" className="btn ghost sm" onClick={() => void chooseFolder()}>Change…</button>
          </div>
        )}
        {kind === 'github' && <><Field label="Repository" ph="user/vault" v={f.repo} on={set('repo')} /><Field label="Access token" ph="github_pat_…" secret v={f.token} on={set('token')} /><Field label="Branch" v={f.branch} on={set('branch')} /></>}
        {kind === 'gitlab' && <><Field label="Server" v={f.baseUrl} on={set('baseUrl')} /><Field label="Project" ph="group/vault" v={f.project} on={set('project')} /><Field label="Access token" secret v={f.token} on={set('token')} /><Field label="Branch" v={f.branch} on={set('branch')} /></>}
        {kind === 'webdav' && <><Field label="Folder URL" ph="https://cloud.example.com/remote.php/dav/files/me/OpenPassword/" v={f.url} on={set('url')} /><Field label="Username" v={f.user} on={set('user')} /><Field label="Password" secret v={f.pass} on={set('pass')} /></>}
        <label className="lbl">Master password<SecretInput value={pw} onChange={setPw} /></label>
        {mode === 'create' && (
          <>
            <div className={`meter s${strength.score}`}><i /><i /><i /><i /></div>
            <label className="lbl">Repeat master password<SecretInput value={pw2} onChange={setPw2} /></label>
            <p className="muted small">Nobody can recover this password, including us. Keep it somewhere safe.</p>
          </>
        )}
        {err && <p className="err">{err}</p>}
        <button className="btn primary lg" disabled={busy || !pw}>{busy ? 'Working…' : mode === 'create' ? 'Create vault' : 'Connect'}</button>
      </form>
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
  return (
    <div className="fbox">
      <input type={show ? 'text' : 'password'} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} autoComplete="off" />
      <button type="button" className="fbtn" onClick={() => setShow((x) => !x)} title={show ? 'Hide' : 'Show'}><IEye size={18} off={show} /></button>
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
              <Avatar title={e.title} />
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
        {pane.kind === 'health' && <Health entries={v.list()} onOpen={(id) => setPane({ kind: 'view', id })} />}
        {pane.kind === 'settings' && (
          <Settings
            onCopy={async (t) => { await copyText(t, 120_000); say('Copied'); }}
            onRemoveVault={async () => { if (confirm(`Remove "${session.record.name}" from this app? Its files in storage stay.`)) { await engine.remove(session.record.id); onLock(); await onRecords(); } }}
            onShare={onShare}
            vaultName={session.record.name}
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

function Detail({ entry, trashed, onEdit, onCopy, onFav, onTrash, onRestore, onPurge, compact }: {
  entry: VaultEntry; trashed: boolean; onEdit?: () => void; onCopy: (t: string, what: string) => void; onFav?: () => void; onTrash?: () => void; onRestore?: () => void; onPurge?: () => void; compact?: boolean;
}) {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(false), [entry.id]);
  const strength = passwordStrength(entry.password);
  return (
    <div className={`pane ${compact ? 'compact' : ''}`}>
      {!compact && (
        <div className="hero">
          <Avatar title={entry.title} big />
          <div className="grow">
            <h2>{entry.title}</h2>
            <p className="muted small">{entry.urls[0] ? hostOf(entry.urls[0]) : 'No website'}</p>
          </div>
          {!trashed && onFav && <button className={`iconbtn ${entry.favorite ? 'fav' : ''}`} onClick={onFav} title="Favorite"><IStar size={18} filled={entry.favorite} /></button>}
          {!trashed && onEdit && <button className="btn primary sm" onClick={onEdit}><IEdit size={15} />Edit</button>}
        </div>
      )}
      <div className="group">
        {entry.username && <Row k="Username" v={entry.username} onCopy={() => onCopy(entry.username, 'Username')} />}
        {entry.email && <Row k="Email" v={entry.email} onCopy={() => onCopy(entry.email!, 'Email')} />}
        {entry.password && (
          <Row k="Password" v={show ? entry.password : '••••••••••••'} mono onCopy={() => onCopy(entry.password, 'Password')}>
            <span className={`dotstr s${strength.score}`} title={strength.label} />
            <button className="iconbtn sm" onClick={() => setShow((s) => !s)} title={show ? 'Hide' : 'Show'}><IEye size={16} off={show} /></button>
          </Row>
        )}
        {entry.totp && <Totp entry={entry} onCopy={(c) => onCopy(c, '2FA code')} />}
      </div>
      {entry.totp && <TotpQr key={entry.id} config={entry.totp} />}
      {entry.urls.length > 0 && <div className="group">{entry.urls.map((u) => <Row key={u} k="Website" v={u} onCopy={() => onCopy(u, 'Address')} />)}</div>}
      {!!entry.passkeys?.length && <div className="group"><Row k="Passkeys" v={`${entry.passkeys.length} saved`} /></div>}
      {entry.notes && <div className="group"><div className="notes">{entry.notes}</div></div>}
      {entry.tags.length > 0 && <div className="tags">{entry.tags.map((t) => <span key={t} className="tag">{t}</span>)}</div>}
      {!compact && (
        <div className="pane-foot">
          <span className="muted small grow">Updated {new Date(entry.updatedAt).toLocaleString()}</span>
          {trashed ? (<><button className="btn ghost sm" onClick={onRestore}>Restore</button><button className="btn danger sm" onClick={onPurge}>Delete forever</button></>)
            : <button className="btn danger-ghost sm" onClick={onTrash}><ITrash size={15} />Move to trash</button>}
        </div>
      )}
    </div>
  );
}

function Row({ k, v, mono, onCopy, children }: { k: string; v: string; mono?: boolean; onCopy?: () => void; children?: ReactNode }) {
  return (
    <div className="kv">
      <span className="k">{k}</span>
      <span className={`v ${mono ? 'mono' : ''}`}>{v}</span>
      {children}
      {onCopy && <button className="iconbtn sm" onClick={onCopy} title="Copy"><ICopy size={16} /></button>}
    </div>
  );
}

/* the live code beside a login in a list: click copies it, without opening the login */
function TotpChip({ entry, onCopy }: { entry: VaultEntry; onCopy: (code: string) => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  let c: ReturnType<typeof generateTotp>;
  try { c = generateTotp(entry.totp!, now); } catch { return null; }
  const period = entry.totp!.period ?? 30;
  const C = 2 * Math.PI * 7;
  const half = Math.ceil(c.code.length / 2);
  const copyCode = (e: { stopPropagation: () => void; preventDefault: () => void }) => { e.stopPropagation(); e.preventDefault(); onCopy(c.code); };
  return (
    <span role="button" tabIndex={0} className={`totpchip ${c.remaining <= 5 ? 'urgent' : ''}`} title="Copy 2FA code" aria-label={`Copy 2FA code for ${entry.title}`}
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
  const period = entry.totp!.period ?? 30;
  const C = 2 * Math.PI * 9;
  const half = Math.ceil(c.code.length / 2);
  return (
    <div className="kv">
      <span className="k">2FA code</span>
      <span className="v mono code">{c.code.slice(0, half)} {c.code.slice(half)}</span>
      <svg width="26" height="26" viewBox="0 0 24 24" className={c.remaining <= 5 ? 'urgent' : ''}>
        <circle cx="12" cy="12" r="9" className="ring-bg" />
        <circle cx="12" cy="12" r="9" className="ring" strokeDasharray={C} strokeDashoffset={C * (1 - c.remaining / period)} transform="rotate(-90 12 12)" />
        <text x="12" y="15.5" textAnchor="middle" className="ring-t">{c.remaining}</text>
      </svg>
      <button className="iconbtn sm" onClick={() => onCopy(c.code)} title="Copy"><ICopy size={16} /></button>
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
  const strength = passwordStrength(password);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr('');
    try {
      const t = totp.trim() ? (totp.trim() === base.totp?.secret ? base.totp : parseTotpInput(totp.trim())) : undefined;
      const { totp: _drop, ...rest } = base;
      setBusy(true);
      await onSave({ ...rest, title: title.trim() || 'Untitled', username, email, password, urls: urls.split('\n').map((u) => u.trim()).filter(Boolean), notes, tags: tags.split(',').map((x) => x.trim()).filter(Boolean), ...(t ? { totp: t } : {}) });
    } catch (x) { setErr(errText(x)); setBusy(false); }
  };
  return (
    <form className="pane" onSubmit={(e) => void submit(e)}>
      <div className="hero">
        <Avatar title={title || '?'} big />
        <input className="titleinput grow" autoFocus placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button type="button" className="btn ghost sm" onClick={onCancel}>Cancel</button>
        <button className="btn primary sm" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
      <div className="card2">
        <div className="two">
          <label className="lbl">Username<input className="field" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" /></label>
          <label className="lbl">Email<input className="field" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" /></label>
        </div>
        <label className="lbl">Password
          <div className="fbox">
            <input className="mono" type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" />
            <button type="button" className="fbtn" onClick={() => setShow((s) => !s)} title={show ? 'Hide' : 'Show'}><IEye size={18} off={show} /></button>
            <button type="button" className="fbtn" onClick={() => { setPassword(generatePassword(DEFAULT_PASSWORD_OPTIONS)); setShow(true); }} title="Generate"><IWand size={18} /></button>
          </div>
        </label>
        {password && <div className={`meter s${strength.score}`}><i /><i /><i /><i /></div>}
      </div>
      <div className="card2">
        <label className="lbl">Websites<textarea className="field" rows={2} placeholder="One address per line" value={urls} onChange={(e) => setUrls(e.target.value)} /></label>
        <ScreenQrCapture onValue={setTotp} onError={setErr} />
        <label className="lbl">2FA secret<input className="field mono" placeholder="Base32 secret or otpauth:// link" type="password" value={totp} onChange={(e) => setTotp(e.target.value)} autoComplete="off" /></label>
      </div>
      <div className="card2">
        <label className="lbl">Notes<textarea className="field" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
        <label className="lbl">Tags<input className="field" placeholder="Comma separated" value={tags} onChange={(e) => setTags(e.target.value)} /></label>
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
  const opts: [keyof PasswordOptions, string][] = [['uppercase', 'Uppercase (A-Z)'], ['lowercase', 'Lowercase (a-z)'], ['digits', 'Digits (0-9)'], ['symbols', 'Symbols (!@#)']];
  return (
    <div className="pane">
      <div className="hero"><h2 className="grow">Password generator</h2></div>
      <div className="gencard">
        <div className="genout mono">{pw}</div>
        <div className={`meter s${s.score}`}><i /><i /><i /><i /></div>
        <div className="genbtns">
          <button className="btn primary" onClick={() => onCopy(pw)}><ICopy size={16} />Copy</button>
          <button className="btn ghost" onClick={() => regen(o)}><ISync size={16} />Regenerate</button>
        </div>
      </div>
      <div className="group">
        <div className="kv"><span className="grow kvt">Length</span><b className="num lenval">{o.length}</b></div>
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

function Health({ entries, onOpen }: { entries: VaultEntry[]; onOpen: (id: string) => void }) {
  const h = useMemo(() => analyzeVaultHealth(entries), [entries]);
  const list = (title: string, items: VaultEntry[]) => items.length > 0 && (
    <div className="group"><div className="ghead">{title} <em>{items.length}</em></div>
      {items.map((e) => <button key={e.id} className="item flat" onClick={() => onOpen(e.id)}><Avatar title={e.title} /><span className="item-text"><b>{e.title}</b><small>{e.username || e.email}</small></span></button>)}
    </div>
  );
  return (
    <div className="pane">
      <div className="hero"><span className="heroico"><IShield size={22} /></span><h2 className="grow">Password health</h2><span className="score num">{h.score}<small>/100</small></span></div>
      {list('Weak', h.weak.map((w) => w.entry))}
      {list('Reused', h.reused.flatMap((g) => g.entries))}
      {list('Missing 2FA', [...h.missingTotp])}
      {!h.weak.length && !h.reused.length && !h.missingTotp.length && <p className="muted">Everything looks good.</p>}
    </div>
  );
}

/* ================================================================ settings */

function Settings({ onCopy, onRemoveVault, vaultName, onShare }: { onShare?: () => Promise<void>; onCopy: (t: string) => void; onRemoveVault: () => void; vaultName: string }) {
  const [st, setSt] = useState<ServerStatus | null>(null);
  const [auto, setAuto] = useState(false);
  const [lockMin, setLockMin] = useState(autoLockMinutes());
  const [showTok, setShowTok] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [serverBusy, setServerBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { void serverStatus().then(setSt); void autostart().then(setAuto); }, []);
  const run = async (f: () => Promise<void>) => { setErr(''); try { await f(); } catch (x) { setErr(errText(x)); } };
  return (
    <div className="pane">
      <div className="hero"><span className="heroico"><IGear size={22} /></span><h2 className="grow">Settings</h2></div>

      {onShare && <div className="share-vault-card"><b>Connect this vault to the extension</b><p className="muted small">Enable the sync server below, then share this vault with the extension. Its name and identity stay the same; encrypted files are stored in the selected folder, with an offline cache in the app.</p><button className="btn primary" disabled={sharing || !st?.url} onClick={() => void run(async () => { setSharing(true); try { await onShare(); setSt(await serverStatus()); } finally { setSharing(false); } })}>{sharing ? 'Enabling…' : 'Share this vault'}</button></div>}
      <div className="quick-save-help"><b>Quick save from any app</b><p className="muted small">Use <kbd>Ctrl / ⌘ + Shift + S</kbd> to open the save panel at the bottom right. Enter the login and save it to this vault.</p>{st?.quick_save_shortcut === false && <p className="err small">The global shortcut is unavailable. Open quick save here or from the tray menu.</p>}<button className="btn ghost sm" onClick={() => void native('open_quick_save')}>Open quick save</button></div>
      <div className="ghead2">App</div>
      <div className="group">
        <SetRow tile={['t-green', <IPower />]} title={`Start with ${navigator.userAgent.includes('Windows') ? 'Windows' : 'the system'}`} sub="Starts in the tray. The sync server follows your sharing setting.">
          <Toggle on={auto} disabled={!inTauri} onChange={(val) => void run(async () => setAuto(await autostart(val)))} />
        </SetRow>
        <SetRow tile={['t-indigo', <IExpand />]} title="Keep running in the tray" sub="Closing the window hides it. Right-click the tray icon for the mobile view. Left-click opens the full app.">
          <Toggle on={st?.close_to_tray ?? true} disabled={!st} onChange={(val) => void run(async () => setSt(await setCloseToTray(val)))} />
        </SetRow>
        <SetRow tile={['t-orange', <ILock />]} title="Auto-lock vault" sub={lockMin === 0 ? 'Off — stays unlocked while running.' : `Locks after ${lockMin} min without keyboard or mouse input.`}>
          <div className="row gap">
            <Toggle on={lockMin > 0} onChange={(on) => { const m = on ? 5 : 0; setLockMin(m); setAutoLockMinutes(m); }} />
            {lockMin > 0 && (
              <select className="field sel" value={lockMin} onChange={(e) => { const m = Number(e.target.value); setLockMin(m); setAutoLockMinutes(m); }}>
                {[1, 5, 15, 30, 60].map((m) => <option key={m} value={m}>{m} min</option>)}
              </select>
            )}
          </div>
        </SetRow>
      </div>

      {st && (
        <>
          <div className="ghead2">Sync server for the browser extension</div>
          <div className="group">
            <SetRow tile={['t-blue', <ISync />]} title="Extension sharing server" sub={st.url ? 'Running at ' + st.url : 'Off. The extension uses its encrypted offline cache until you turn this on.'}>
              <Toggle on={!!st.url} disabled={serverBusy || sharing} onChange={on => void run(async () => { setServerBusy(true); try { setSt(await setServerEnabled(on)); } finally { setServerBusy(false); } })} />
            </SetRow>
            {st.url && <SetRow title="Server address" sub={st.url}><button className="btn ghost xs" onClick={() => onCopy(st.url!)}><ICopy size={14} />Copy</button></SetRow>}
            <SetRow tile={['t-teal', <IFolder />]} title="Vault folder" sub={st.dir}>
              <button className="btn ghost xs" onClick={() => void run(async () => { const n = await pickVaultFolder(); if (n) setSt(n); })}><IFolder size={14} />Change…</button>
            </SetRow>
            <SetRow tile={['t-violet', <IKey />]} title="Pairing token" sub={st.token ? 'The extension must send this token: paste it into its Desktop app storage.' : 'Off: any program on this computer can reach the server.'}>
              {st.token ? (
                <div className="col">
                  <button className="btn ghost xs" onClick={() => setShowTok((s) => !s)}>{showTok ? 'Hide' : 'Show'}</button>
                  <button className="btn ghost xs" onClick={() => onCopy(st.token)}>Copy</button>
                  <button className="btn ghost xs" onClick={() => void run(async () => { if (confirm('Create a new token? The extension stops syncing until you paste the new one.')) setSt(await setServerToken(newToken())); })}>New</button>
                  <button className="btn danger-ghost xs" onClick={() => void run(async () => setSt(await setServerToken('')))}>Off</button>
                </div>
              ) : <button className="btn primary xs" onClick={() => void run(async () => { setSt(await setServerToken(newToken())); setShowTok(true); })}>Create token</button>}
            </SetRow>
            {st.token && <div className="kv"><code className="token">{showTok ? st.token : '•'.repeat(32)}</code></div>}
          </div>
          <p className="muted small">In the extension: Settings, Vaults, add a vault, choose Desktop app and Existing vault, then the address and token above.</p>
        </>
      )}

      <div className="ghead2">This vault</div>
      <div className="group">
        <SetRow tile={['t-red', <ITrash />]} title={`Remove "${vaultName}" from this app`} sub="Its encrypted files in storage are not touched.">
          <button className="btn danger-ghost xs" onClick={onRemoveVault}>Remove</button>
        </SetRow>
      </div>
      {err && <p className="err">{err}</p>}
      <div className="row gap">
        <span className="muted small grow">Open Password 0.2.0 · MIT</span>
        {inTauri && <button className="btn ghost sm" onClick={() => void native('quit')}><IPower size={15} />Quit</button>}
      </div>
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

function Mini({ session, onLock, onShare, onRemoveVault, syncState }: { syncState?: SyncState; session: OpenVault; onLock: () => void; onShare?: () => Promise<void>; onRemoveVault: () => Promise<void> }) {
  const [tab, setTab] = useState<'vault' | 'generator' | 'security' | 'settings'>('vault');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sub, setSub] = useState<{ kind: 'detail'; id: string } | { kind: 'edit'; id: string | null } | null>(null);
  const [dir, setDir] = useState<'fwd' | 'back'>('fwd');
  const [rev, setRev] = useState(0);
  const [toast, say] = useToast();
  const vault = session.vault;
  const all = vault.list();
  const trashedList = vault.listTrash();
  const base = filter === 'trash' ? trashedList : query ? vault.search(query) : all;
  const entries = byFilter(base, filter).slice().sort((a, b) => a.title.localeCompare(b.title));
  const detailEntry = sub?.kind === 'detail' ? vault.get(sub.id as never) : undefined;
  const editEntry = sub?.kind === 'edit' && sub.id ? vault.get(sub.id as never) : undefined;
  const copy = async (text: string, label: string) => { try { await copyText(text); say(label + ' copied'); } catch (error) { say(errText(error)); } };
  const tabs = [['vault', 'Vault', <IKey size={21} />], ['generator', 'Generate', <IWand size={21} />], ['security', 'Security', <IShield size={21} />], ['settings', 'Settings', <IGear size={21} />]] as const;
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
    <div className="phone-top"><div><small className="mobile-kicker"><Logo size={22} /><span>OPEN PASSWORD / {session.record.name}</span></small><h1>{sub?.kind === 'edit' ? (sub.id ? 'Edit' : 'New login') : tabs.find(t => t[0] === tab)![1]}</h1></div><div className="row gap"><button className="iconbtn" aria-label="Add login" title="Add login" onClick={() => openEdit(null)}><IPlus size={18}/></button><button className="iconbtn" title="Lock vault" aria-label="Lock vault" onClick={onLock}><ILock size={18}/></button></div></div>
    {tab === 'vault' && !sub && <div className="phone-head"><label className="search"><ISearch size={17}/><input autoFocus aria-label="Search vault" placeholder="Search your vault…" value={query} onChange={e => setQuery(e.target.value)}/></label><div className="chips"><button className={'chip ' + (filter === 'all' ? 'on' : '')} onClick={() => setFilter('all')}>All · {all.length}</button><button className={'chip ' + (filter === 'favorites' ? 'on' : '')} onClick={() => setFilter('favorites')}>Favorites</button>{all.some(e => e.totp) && <button className={'chip ' + (filter === 'totp' ? 'on' : '')} onClick={() => setFilter('totp')}>2FA</button>}{trashedList.length > 0 && <button className={'chip ' + (filter === 'trash' ? 'on' : '')} onClick={() => setFilter('trash')}>Trash · {trashedList.length}</button>}</div></div>}
    <div className={`phone-body slide-${dir}`} key={viewKey}>
      {tab === 'vault' && (sub?.kind === 'edit' ? (
        <>
          <button className="mobile-back" onClick={goBack}><IBack size={16}/>Back</button>
          <Editor entry={editEntry} onCancel={goBack} onSave={async (input) => {
            const saved = editEntry ? await vault.update(editEntry.id, input) : await vault.add(input);
            setRev(n => n + 1);
            setDir('back');
            setSub({ kind: 'detail', id: saved.id });
            say(editEntry ? 'Saved' : 'Added');
          }} />
        </>
      ) : detailEntry ? (
        <>
          <button className="mobile-back" onClick={goBack}><IBack size={16}/>All items</button>
          <div className="entryhead"><Avatar title={detailEntry.title} big/><b>{detailEntry.title}</b></div>
          <Detail entry={detailEntry} trashed={filter === 'trash'} compact onCopy={(text,label) => void copy(text,label)}/>
          <div className="mini-actions">
            {filter === 'trash' ? (
              <>
                <button className="btn primary sm" onClick={async () => { await vault.restore(detailEntry.id); setRev(n => n + 1); goBack(); say('Restored'); }}>Restore</button>
                <button className="btn danger sm" onClick={async () => { await vault.remove(detailEntry.id); setRev(n => n + 1); goBack(); say('Deleted permanently'); }}>Delete forever</button>
              </>
            ) : (
              <>
                <button className="btn primary sm" onClick={() => openEdit(detailEntry.id)}><IEdit size={15}/>Edit</button>
                <button className="btn ghost sm" onClick={async () => { await vault.trash(detailEntry.id); setRev(n => n + 1); goBack(); say('Moved to trash'); }}><ITrash size={15}/>Trash</button>
              </>
            )}
          </div>
        </>
      ) : (
        <div className="rows" data-rev={rev}>{entries.map(e => <div className="quick-item" key={e.id}><button className="quick-item-open" onClick={() => openDetail(e.id)}><Avatar title={e.title}/><span><b>{e.title}</b><small>{e.username || e.email || e.urls[0] || 'Login'}</small></span></button>{e.totp && filter !== 'trash' && <TotpChip entry={e} onCopy={(c) => void copy(c, '2FA code')} />}{e.password && filter !== 'trash' && !(filter === 'totp' && e.totp) && <button className="iconbtn" aria-label={'Copy password for ' + e.title} onClick={() => void copy(e.password,'Password')}><ICopy size={17}/></button>}</div>)}{!entries.length && <p className="center-text muted">{query ? 'No matches found.' : filter === 'trash' ? 'Trash is empty.' : 'No items yet.'}</p>}</div>
      ))}
      {tab === 'generator' && <Generator onCopy={text => void copy(text,'Password')}/>}
      {tab === 'security' && <Health entries={all} onOpen={id => { setTab('vault'); openDetail(id); }}/>}
      {tab === 'settings' && <Settings onShare={onShare} onCopy={(text) => void copy(text,'Value')} onRemoveVault={() => void onRemoveVault()} vaultName={session.record.name}/>}
    </div>
    <nav className="tabbar" aria-label="Quick access navigation">{tabs.map(([id,label,icon]) => <button key={id} className={'tab ' + (tab === id ? 'on' : '')} aria-current={tab === id ? 'page' : undefined} onClick={() => switchTab(id)}>{icon}<span>{label}</span></button>)}</nav>
    {toast && <div className="toast" role="status">{toast}</div>}
  </div>;
}

function MiniEmpty() {
  return (
    <div className="center lockbg is-mini">
      <div className="lock"><Logo size={44} /><h1>No vault yet</h1>
        <button className="btn primary" onClick={() => void native('open_full')}>Open the app to set one up</button>
      </div>
    </div>
  );
}

/* ================================================================ bits */

function SyncBadge({ state }: { state: SyncState }) {
  return <span className={'sync-badge ' + state} role="status">{state === 'syncing' ? 'Syncing…' : state === 'retrying' ? 'Saved locally · retrying sync' : 'Automatically synced'}</span>;
}

function Toggle({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} disabled={disabled} className={`toggle ${on ? 'on' : ''}`} onClick={() => onChange(!on)}><i /></button>;
}

function Avatar({ title, big }: { title: string; big?: boolean }) {
  const ch = (title.trim()[0] ?? '?').toUpperCase();
  let h = 0;
  for (const c of title) h = (h * 31 + c.charCodeAt(0)) % 360;
  return <span className={`avatar ${big ? 'big' : ''}`} style={{ ['--h' as string]: h }}>{ch}</span>;
}

// Canonical brand artwork, copied from apps/web/public/logo.png for offline packaging.
function Logo({ size }: { size: number }) {
  return <img className="brand-logo" src={brandLogo} width={size} height={size} alt="" aria-hidden="true" draggable={false} />;
}
