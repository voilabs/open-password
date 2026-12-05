import type { Vault } from '../../../src/core/vault';

export type SyncState = 'syncing' | 'synced' | 'retrying';

/** One scheduler per unlocked session, independent of the visible desktop view. */
export function startAutoSync(vault: Pick<Vault, 'sync' | 'onChange' | 'isLocked'>, onState: (state: SyncState) => void, onSynced: () => void, interval = 5000): { stop: () => void; request: () => void } {
  let stopped = false;
  let running = false;
  let again = false;
  let debounce: ReturnType<typeof setTimeout> | undefined;
  const request = async (): Promise<void> => {
    if (stopped || vault.isLocked) return;
    if (running) { again = true; return; }
    running = true;
    onState('syncing');
    try {
      const report = await vault.sync();
      if (!stopped) { onState(report.errors.length ? 'retrying' : 'synced'); onSynced(); }
    } catch { if (!stopped) onState('retrying'); }
    finally {
      running = false;
      if (again && !stopped) { again = false; void request(); }
    }
  };
  const off = vault.onChange(() => {
    clearTimeout(debounce);
    debounce = setTimeout(() => void request(), 150);
  });
  const timer = setInterval(() => void request(), interval);
  void request();
  return { request: () => { void request(); }, stop: () => { stopped = true; clearTimeout(debounce); clearInterval(timer); off(); } };
}
