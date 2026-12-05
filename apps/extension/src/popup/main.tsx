import { StrictMode, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { applyDocumentLocale, initI18n, t } from '../shared/i18n';
import { send, type Bootstrap } from '../shared/messages';
import { Logo } from '../ui/brand';
import { ConfirmProvider } from '../ui/confirm';
import { Spinner } from '../ui/ui';
import { loadSavedTheme } from '../ui/theme';
import { useActivity } from './hooks/useActivity';
import { LockScreen } from './screens/LockScreen';
import { SetupScreen } from './screens/SetupScreen';
import { VaultScreen } from './screens/VaultScreen';
import '../ui/theme.css';

applyDocumentLocale();
document.title = t('extName');
loadSavedTheme();

function App(): JSX.Element {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [err, setErr] = useState('');

  // Tek istek: durum + kayıtlar + sekme eşleşmeleri
  const load = useCallback(() => {
    send('bootstrap', {}).then(setBoot, (e: Error) => setErr(e.message));
  }, []);
  useEffect(load, [load]);

  useActivity(boot?.state.status === 'unlocked');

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
      return <SetupScreen state={boot.state} onDone={load} />;
    case 'locked':
      return <LockScreen state={boot.state} onDone={load} />;
    case 'unlocked':
      return <VaultScreen initial={boot} onLocked={load} />;
  }
}

const el = document.getElementById('root');
if (el) {
  // Seçili dil yüklendikten sonra çiz
  void initI18n().then(() => {
  applyDocumentLocale();
  document.title = t('extName');
  createRoot(el).render(
    <StrictMode>
      <ConfirmProvider>
        <App />
      </ConfirmProvider>
    </StrictMode>,
  );
  });
}
