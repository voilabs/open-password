/* Update check against the GitHub releases (in Rust, see src-tauri/src/update.rs). The app
   checks on start and every few hours, shows a banner, and installs only when asked. */
import { useEffect, useState } from 'react';
import { inTauri, native } from './platform';

export type UpdateInfo = { version: string; notes: string; url: string | null; page: string };
/* install: null when idle; "download" with progress (0–1, or null when the size is unknown), then
   "install" while the installer replaces the app and it restarts */
export type Install = { phase: 'download' | 'install'; progress: number | null } | null;
type State = { checking: boolean; info: UpdateInfo | null; checked: boolean; error: string; install: Install };

let state: State = { checking: false, info: null, checked: false, error: '', install: null };
const listeners = new Set<(s: State) => void>();
const emit = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((l) => l(state)); };

export async function checkForUpdate(): Promise<void> {
  if (!inTauri || state.checking) return;
  emit({ checking: true, error: '' });
  try { emit({ info: (await native<UpdateInfo | null>('check_update')) ?? null, checked: true }); }
  catch (e) { emit({ error: String(e) }); }
  finally { emit({ checking: false }); }
}

/* "restart": the app quits and comes back updated; "opened": the installer is open beside the app.
   Rust installs only the release its own last check found, after verifying its signature. */
export async function installUpdate(): Promise<string> {
  if (state.install) return 'busy';
  emit({ install: { phase: 'download', progress: 0 }, error: '' });
  const { listen } = await import('@tauri-apps/api/event');
  const off = await listen<{ done: number; total: number | null }>('update-progress', ({ payload: p }) => {
    const progress = p.total ? Math.min(1, p.done / p.total) : null;
    emit({ install: { phase: progress === 1 ? 'install' : 'download', progress } });
  });
  try {
    const r = await native<string>('install_update');
    emit({ install: r === 'restart' ? { phase: 'install', progress: 1 } : null });
    return r;
  } catch (e) {
    emit({ install: null });
    throw e;
  } finally {
    off();
  }
}

export function useUpdate(): State {
  const [s, set] = useState(state);
  useEffect(() => { listeners.add(set); return () => { listeners.delete(set); }; }, []);
  return s;
}

let started = false;
export function startUpdateChecks(): void {
  if (started || !inTauri) return;
  started = true;
  window.setTimeout(() => void checkForUpdate(), 8_000);
  window.setInterval(() => void checkForUpdate(), 6 * 60 * 60 * 1000);
}

/* the banner stays away for a version once dismissed */
const DISMISSED = 'op.update.dismissed';
export const isDismissed = (v: string) => localStorage.getItem(DISMISSED) === v;
export const dismiss = (v: string) => localStorage.setItem(DISMISSED, v);
