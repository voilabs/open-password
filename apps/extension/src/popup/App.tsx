import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { applyDocumentLocale, initI18n, t } from '../shared/i18n';
import { send, type Bootstrap } from '../shared/messages';
import { Logo } from '../ui/brand';
import { ConfirmProvider } from '../ui/confirm';
import { Spinner } from '../ui/ui';
import { loadSavedTheme } from '../ui/theme';
import { useActivity } from './hooks/useActivity';
import { FirstSyncScreen } from './screens/FirstSyncScreen';
import { LockScreen } from './screens/LockScreen';
import { SetupScreen } from './screens/SetupScreen';
import { VaultScreen } from './screens/VaultScreen';
import '../ui/theme.css';

function App({ large }: { large: boolean }): JSX.Element {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [err, setErr] = useState('');
  /** "Open anyway" after the first sync failed */
  const [skipped, setSkipped] = useState(false);

  // Tek istek: durum + kayıtlar + sekme eşleşmeleri
  const load = useCallback(() => {
    send('bootstrap', {}).then(setBoot, (e: Error) => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  const unlocked = boot?.state.status === 'unlocked';
  useActivity(unlocked);

  // The popup closes by itself, a tab stays: when the vault locks, nothing of it may stay on screen
  useEffect(() => {
    if (!large || !unlocked) return;
    const check = (): void => {
      send('getState', {}).then((s) => s.status !== 'unlocked' && load(), load);
    };
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string): void => {
      if (area === 'session' && Object.values(changes).some((c) => c.newValue === undefined)) check();
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => chrome.storage.onChanged.removeListener(onChanged);
  }, [large, unlocked, load]);

  if (err || !boot) {
    return (
      <div className="grid h-full place-items-center">
        <div className="flex flex-col items-center gap-3 text-muted">
          <Logo size={44} />
          {err ? <p className="px-6 text-center text-xs text-danger">{err}</p> : <Spinner />}
        </div>
      </div>
    );
  }

  switch (boot.state.status) {
    case 'uninitialized':
      return large ? (
        <div className="grid h-full place-items-center p-6">
          <div className="animate-in h-[580px] max-h-full w-[780px] overflow-hidden rounded-3xl border hairline shadow-pop">
            <SetupScreen state={boot.state} onDone={load} />
          </div>
        </div>
      ) : (
        <SetupScreen state={boot.state} onDone={load} />
      );
    case 'locked':
      return <LockScreen state={boot.state} onDone={load} />;
    case 'unlocked':
      if (boot.firstSync && !skipped) return <FirstSyncScreen state={boot.state} onDone={load} onSkip={() => setSkipped(true)} />;
      return <VaultScreen initial={boot} large={large} onLocked={load} />;
  }
}

/** Draws the vault into the page. @param large in a browser tab instead of the popup */
export function mountVault(large: boolean): void {
  applyDocumentLocale();
  loadSavedTheme();
  const el = document.getElementById('root');
  if (!el) return;
  // Seçili dil yüklendikten sonra çiz
  void initI18n().then(() => {
    applyDocumentLocale();
    document.title = t('extName');
    createRoot(el).render(
      <StrictMode>
        <ConfirmProvider>
          <App large={large} />
        </ConfirmProvider>
      </StrictMode>,
    );
  });
}
