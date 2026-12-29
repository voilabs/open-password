/** Webview tarafı: kalıcı anahtar-değer deposu ve CORS'a takılmayan fetch. */
import type { KeyValueStore } from '../../../src/core/storage/adapter';
import type { UUID } from '../../../src/core/types';
import { moveUse, parseUse, rememberUse, type LastUsed } from '../../../src/core/usage';
import type { FetchLike } from '../../../src/core/storage/backend';

const PREFIX = 'op:';

/** Webview'in localStorage'ı Tauri'nin uygulama veri klasöründe kalıcıdır; yalnızca şifreli veri yazılır. */
export class LocalStore implements KeyValueStore {
  async get<T>(key: string): Promise<T | undefined> {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? undefined : (JSON.parse(raw) as T);
  }
  async set<T>(key: string, value: T): Promise<void> {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  }
  async remove(key: string): Promise<void> {
    localStorage.removeItem(PREFIX + key);
  }
  async keys(prefix = ''): Promise<string[]> {
    const out: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX + prefix)) out.push(k.slice(PREFIX.length));
    }
    return out;
  }
}

export const inTauri = '__TAURI_INTERNALS__' in window;

/** Tauri'de yerel HTTP eklentisi (WebDAV, kendi GitLab'ın), tarayıcıda normal fetch. */
let serverToken = '';
const LOCAL_SERVER = /^http:\/\/(127\.0\.0\.1|localhost):43110\//;

export async function nativeFetch(): Promise<FetchLike | undefined> {
  if (!inTauri) return undefined;
  const { fetch } = await import('@tauri-apps/plugin-http');
  serverToken = (await serverStatus())?.token ?? '';
  // Bu uygulamanın kendi sunucusuna giden isteklere güncel eşleştirme anahtarını ekler
  return (input, init) => {
    if (serverToken && LOCAL_SERVER.test(input)) {
      const headers = new Headers(init?.headers);
      headers.set('Authorization', `Bearer ${serverToken}`);
      return fetch(input, { ...init, headers });
    }
    return fetch(input, init);
  };
}

export async function setServerToken(token: string): Promise<ServerStatus> {
  const { invoke } = await import('@tauri-apps/api/core');
  const st = await invoke<ServerStatus>('set_token', { token });
  serverToken = st.token;
  return st;
}

export function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function autostart(on?: boolean): Promise<boolean> {
  if (!inTauri) return false;
  const a = await import('@tauri-apps/plugin-autostart');
  if (on === true) await a.enable();
  if (on === false) await a.disable();
  return a.isEnabled();
}

/* When each login was last used on this computer: ids and times only, no names or sites. */
const USED_KEY = 'op:pref:lastUsed';
export const lastUsed = (): LastUsed => parseUse(localStorage.getItem(USED_KEY));
export const markUsed = (id: UUID): void => localStorage.setItem(USED_KEY, JSON.stringify(rememberUse(lastUsed(), id, Date.now())));
export const moveUsed = (keep: UUID, others: readonly UUID[]): void => localStorage.setItem(USED_KEY, JSON.stringify(moveUse(lastUsed(), keep, others)));

const LOCK_KEY = 'op:pref:autolock';
export const autoLockMinutes = (): number => Number(localStorage.getItem(LOCK_KEY) ?? 5);
export const setAutoLockMinutes = (m: number): void => localStorage.setItem(LOCK_KEY, String(m));

export async function copyText(text: string, clearAfterMs = 30_000): Promise<void> {
  await navigator.clipboard.writeText(text);
  window.setTimeout(async () => {
    try {
      if ((await navigator.clipboard.readText()) === text) await navigator.clipboard.writeText('');
    } catch {
      /* pano okunamıyorsa dokunma */
    }
  }, clearAfterMs);
}

export interface ServerStatus { url: string | null; dir: string; default_dir: string; has_vault: boolean; token: string; close_to_tray: boolean; quick_save_shortcut?: boolean }

export async function serverStatus(): Promise<ServerStatus | null> {
  if (!inTauri) return null;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<ServerStatus>('server_status');
}

export async function setServerEnabled(on: boolean): Promise<ServerStatus> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<ServerStatus>('set_server_enabled', { on });
}

/** Klasör seçtirir (USB bellek olabilir) ve yerel sunucuyu oraya yönlendirir. İptalde null. */
export async function pickVaultFolder(): Promise<ServerStatus | null> {
  if (!inTauri) throw new Error('Folders can be chosen in the desktop app only.');
  const { open } = await import('@tauri-apps/plugin-dialog');
  const dir = await open({ directory: true, multiple: false, title: 'Choose a folder for the vault' });
  if (typeof dir !== 'string') return null;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<ServerStatus>('set_vault_dir', { dir });
}

export async function windowAction(a: 'minimize' | 'maximize' | 'close'): Promise<void> {
  if (!inTauri) return;
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  const w = getCurrentWindow();
  if (a === 'minimize') await w.minimize();
  else if (a === 'maximize') await w.toggleMaximize();
  else await w.close();
}

export type ViewMode = 'mini' | 'save';

export async function onLockRequested(cb: () => void): Promise<() => void> {
  if (!inTauri) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  return listen('lock-vault', cb);
}

export async function onViewMode(cb: (m: ViewMode) => void): Promise<() => void> {
  if (!inTauri) return () => {};
  const { listen } = await import('@tauri-apps/api/event');
  return listen<ViewMode>('view-mode', (e) => cb(e.payload));
}

export async function native<R = void>(cmd: string, args?: Record<string, unknown>): Promise<R> {
  if (!inTauri) return undefined as R;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<R>(cmd, args);
}

/* the running app's version (package version outside Tauri, for the browser preview) */
export async function appVersion(): Promise<string> {
  if (!inTauri) return '0.4.1';
  const { getVersion } = await import('@tauri-apps/api/app');
  return getVersion();
}

export async function setCloseToTray(on: boolean): Promise<ServerStatus> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<ServerStatus>('set_close_to_tray', { on });
}

export async function setDesktopSession(key: string | null): Promise<void> {
  if (!inTauri) return;
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('set_desktop_session', { key });
}
