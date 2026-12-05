import { VaultSwitcher } from '../components/VaultSwitcher';
import { useState, type FormEvent } from 'react';
import { t } from '../../shared/i18n';
import { send, type StateInfo } from '../../shared/messages';
import { Logo } from '../../ui/brand';
import { useConfirm } from '../../ui/confirm';
import { IconLogin } from '../../ui/icons';
import { ErrorText, PasswordInput, Spinner, useTransientError } from '../../ui/ui';

export function LockScreen({ state, onDone }: { state: StateInfo; onDone: () => void }): JSX.Element {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useTransientError();
  const confirm = useConfirm();

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await send('unlock', { masterPassword: pw });
      onDone();
    } catch (e2) {
      setErr((e2 as Error).message);
      setPw('');
    } finally {
      setBusy(false);
    }
  };

  const reset = async (): Promise<void> => {
    const ok = await confirm({
      title: t('resetDeviceTitle'),
      message: t('resetDeviceMsg'),
      confirmLabel: t('reset'),
      danger: true,
    });
    if (!ok) return;
    await send('resetDevice', {});
    onDone();
  };

  return (
    <div className="relative grid h-full place-items-center overflow-hidden p-6">
      {state.vaults.length > 1 && (
        <div className="absolute left-4 top-3 z-10">
          <VaultSwitcher state={state} onChanged={onDone} />
        </div>
      )}

      <div className="animate-in panel relative w-full max-w-[400px] !rounded-3xl p-8">
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <Logo size={54} />
            <div>
              <h1 className="text-[20px] font-semibold tracking-tight">{t('vaultLocked')}</h1>
              {state.repo && <p className="mt-0.5 font-mono text-[12px] text-muted">{state.repo}</p>}
              {state.storageKind === 'desktop' && (
                <p className={`mt-1 text-[11px] font-medium ${state.desktopOnline ? 'text-ok' : 'text-muted'}`}>
                  {state.desktopOnline ? t('desktopOnline') : t('desktopOffline')}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <PasswordInput
              value={pw}
              onChange={(e) => setPw(e.target.value)}
              placeholder={t('pkMasterPwPlaceholder')}
              autoFocus
              required
              trailing={
                <button
                  type="submit"
                  disabled={busy || !pw}
                  aria-label={t('unlock')}
                  className="btn-primary mr-0.5 grid h-7 w-7 place-items-center rounded-lg transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-200 ease-spring active:scale-90 disabled:opacity-30"
                >
                  {busy ? <Spinner size={12} /> : <IconLogin size={14} />}
                </button>
              }
            />
            <ErrorText>{err}</ErrorText>
            {busy && <p className="text-center text-[11px] text-muted">{t('derivingKey')}</p>}
          </div>
        </form>

        <div className="mt-5 border-t hairline pt-4 text-center">
          <button type="button" onClick={() => void reset()} className="text-[12px] text-muted/80 transition hover:text-danger">
            {t('resetThisDevice')}
          </button>
        </div>
      </div>
    </div>
  );
}
