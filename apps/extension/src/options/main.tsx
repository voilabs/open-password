import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { applyDocumentLocale, initI18n, t } from '../shared/i18n';
import { send, type Bootstrap } from '../shared/messages';
import { Logo } from '../ui/brand';
import { ConfirmProvider } from '../ui/confirm';
import { loadSavedTheme } from '../ui/theme';
import { Spinner } from '../ui/ui';
import { useActivity } from '../popup/hooks/useActivity';
import { LockScreen } from '../popup/screens/LockScreen';
import { SettingsScreen } from '../popup/screens/SettingsScreen';
import { SetupScreen } from '../popup/screens/SetupScreen';
import '../ui/theme.css';

applyDocumentLocale();
document.title = t('optionsPageTitle');
loadSavedTheme();

function OptionsApp(): JSX.Element {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [err, setErr] = useState('');

  const load = useCallback(() => {
    send('bootstrap', {}).then(setBoot, (e: Error) => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  useActivity(boot?.state.status === 'unlocked');

  if (err || !boot) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="flex flex-col items-center gap-3 text-muted">
          <Logo size={48} />
          {err ? <p className="px-6 text-center text-xs text-danger">{err}</p> : <Spinner />}
        </div>
      </div>
    );
  }

  if (boot.state.status === 'uninitialized') {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <div className="op-app animate-in h-[580px] w-[780px] overflow-hidden rounded-3xl border hairline shadow-pop">
          <SetupScreen state={boot.state} onDone={load} />
        </div>
      </div>
    );
  }

  if (boot.state.status === 'locked') {
    return (
      <div className="min-h-screen">
        <LockScreen state={boot.state} onDone={load} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-bg">
      <SettingsScreen
        state={boot.state}
        entries={boot.entries}
        entryVault={boot.entryVault}
        lastUsed={boot.lastUsed}
        onMerged={load}
        onState={(st) => setBoot((b) => (b ? { ...b, state: st } : b))}
        onImported={load}
        onReset={load}
        closeLabel={t('optionsCloseTab')}
        onClose={() => window.close()}
      />
    </div>
  );
}

const el = document.getElementById('root');
if (el) {
  // Seçili dil yüklendikten sonra çiz
  void initI18n().then(() => {
  applyDocumentLocale();
  document.title = t('optionsPageTitle');
  createRoot(el).render(
    <StrictMode>
      <ConfirmProvider>
        <OptionsApp />
      </ConfirmProvider>
    </StrictMode>,
  );
  });
}
