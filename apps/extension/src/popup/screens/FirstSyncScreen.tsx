import { useCallback, useEffect, useState } from 'react';
import { t } from '../../shared/i18n';
import { send, type StateInfo } from '../../shared/messages';
import { Logo } from '../../ui/brand';
import { Button, ErrorText, Spinner } from '../../ui/ui';

/** A vault that was just connected and has not come down yet: says so instead of showing an empty vault. */
export function FirstSyncScreen({ state, onDone, onSkip }: { state: StateInfo; onDone: () => void; onSkip: () => void }): JSX.Element {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(true);

  const run = useCallback(async () => {
    setBusy(true);
    setErr('');
    try {
      // Joins the sync that connecting has started
      const report = await send('sync', {});
      if (report.errors[0] && report.pulled.length === 0) {
        setErr(report.errors[0].message);
        setBusy(false);
      } else onDone();
    } catch (e) {
      const error = e as Error;
      if (error.name === 'LOCKED') return onDone();
      setErr(error.message);
      setBusy(false);
    }
  }, [onDone]);
  useEffect(() => void run(), [run]);

  return (
    <div className="grid h-full place-items-center p-6">
      <div className="animate-in w-full max-w-[400px]" role="status" aria-busy={busy}>
        <Logo size={44} />
        <h1 className="mt-5 font-display text-[40px] leading-[1] tracking-[-0.05em]">{busy ? t('firstSyncTitle') : t('firstSyncFailed')}</h1>
        {state.repo && <p className="mt-3 break-words font-mono text-[12px] text-muted">{state.repo}</p>}
        {busy ? (
          <p className="mt-5 flex items-start gap-3 text-[14px] leading-snug text-muted">
            <span className="mt-0.5 shrink-0">
              <Spinner size={16} />
            </span>
            {t('firstSyncDesc')}
          </p>
        ) : (
          <div className="mt-5 space-y-4">
            <ErrorText>{err}</ErrorText>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void run()}>{t('vaultSyncNow')}</Button>
              <button type="button" onClick={onSkip} className="h-9 bg-line/[0.06] px-4 text-[13px] font-medium transition-colors hover:bg-line/[0.1]">
                {t('firstSyncSkip')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
