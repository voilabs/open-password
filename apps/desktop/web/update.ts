/* Update check against the GitHub releases (in Rust, see src-tauri/src/update.rs). The app
   checks on start and every few hours, shows a banner, and installs only when asked. */
import { useEffect, useState } from 'react';
import { inTauri, native } from './platform';

export type UpdateInfo = { version: string; notes: string; url: string | null; page: string };
type State = { checking: boolean; info: UpdateInfo | null; checked: boolean; error: string };

let state: State = { checking: false, info: null, checked: false, error: '' };
const listeners = new Set<(s: State) => void>();
const emit = (next: Partial<State>) => { state = { ...state, ...next }; listeners.forEach((l) => l(state)); };

export async function checkForUpdate(): Promise<void> {
  if (!inTauri || state.checking) return;
  emit({ checking: true, error: '' });
  try { emit({ info: (await native<UpdateInfo | null>('check_update')) ?? null, checked: true }); }
  catch (e) { emit({ error: String(e) }); }
  finally { emit({ checking: false }); }
}

/* "restart": the app quits for the installer; "opened": the installer is open beside the app */
export const installUpdate = (url: string) => native<string>('install_update', { url });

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
