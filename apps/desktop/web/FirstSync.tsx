import { useCallback, useEffect, useState } from 'react';
import type { Engine, OpenVault } from '../src/engine';
import { useT } from './i18n';
import { Logo } from './App';

/** A vault that was just connected and has not come down yet: says so instead of showing an empty vault. */
export function FirstSync({ engine, session, onDone }: { engine: Engine; session: OpenVault; onDone: () => void }) {
  const t = useT();
  const [err, setErr] = useState<string | null>(null);
  const run = useCallback(async () => {
    setErr(null);
    try {
      const report = await engine.firstSync(session);
      if (session.vault.isLocked) return;
      if (report) setErr(report);
      else onDone();
    } catch (e) {
      setErr((e as Error).message);
    }
    // onDone only sets state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, session]);
  useEffect(() => void run(), [run]);

  return (
    <div className="center lockbg is-mini">
      <div className="lock" role="status" aria-busy={err === null}>
        <div className="lock-mark"><Logo size={44} /></div>
        <h1>{err === null ? t('firstSyncTitle') : t('firstSyncFailed')}</h1>
        <p>{session.record.name} · {session.record.label}</p>
        {err === null ? (
          <p className="first-sync"><span className="spin" />{t('firstSyncDesc')}</p>
        ) : (
          <>
            <p className="err">{err}</p>
            <button type="button" className="btn primary lg" onClick={() => void run()}>{t('firstSyncRetry')}</button>
            <button type="button" className="btn" onClick={onDone}>{t('firstSyncSkip')}</button>
          </>
        )}
      </div>
    </div>
  );
}
