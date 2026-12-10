import { VaultSwitcher } from '../components/VaultSwitcher';
import { useState, type FormEvent } from 'react';
import { t } from '../../shared/i18n';
import { send, type StateInfo } from '../../shared/messages';
import { Logo } from '../../ui/brand';
import { useConfirm } from '../../ui/confirm';
import { IconLogin } from '../../ui/icons';
import { ErrorText, Spinner, useTransientError } from '../../ui/ui';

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

      {/* Masaüstü kilit ekranıyla aynı dil: kâğıt zemin, büyük display başlık, tek birincil eylem */}
      <div className="animate-in relative w-full max-w-[400px]">
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
          <Logo size={44} />
          <div>
            <h1 className="font-display text-[48px] leading-[0.95] tracking-[-0.05em]">{t('vaultLocked')}</h1>
            {state.repo && <p className="mt-3 font-mono text-[12px] text-muted">{state.repo}</p>}
            {state.storageKind === 'desktop' && (
              <p className={`mt-2 flex items-center gap-2 text-[12px] font-medium ${state.desktopOnline ? 'text-ok' : 'text-muted'}`}>
                <span className={`h-2 w-2 ${state.desktopOnline ? 'bg-ok' : 'bg-dot'}`} aria-hidden />
                {state.desktopOnline ? t('desktopOnline') : t('desktopOffline')}
              </p>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex h-[52px] items-center gap-2 rounded-full border hairline bg-elevated pl-4 pr-[5px] transition-colors focus-within:border-accent">
              <input
                type="password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder={t('pkMasterPwPlaceholder')}
                aria-label={t('pkMasterPwPlaceholder')}
                autoFocus
                required
                spellCheck={false}
                autoComplete="off"
                className="op-shape h-full min-w-0 flex-1 bg-transparent text-[14px] text-fg outline-none placeholder:text-muted/80"
              />
              <button
                type="submit"
                disabled={busy || !pw}
                aria-label={t('unlock')}
                className="btn-primary grid h-[42px] w-[42px] shrink-0 place-items-center active:scale-95 disabled:opacity-40"
              >
                {busy ? <Spinner size={14} /> : <IconLogin size={16} />}
              </button>
            </div>
            <ErrorText>{err}</ErrorText>
            {busy && <p className="text-[12px] text-muted">{t('derivingKey')}</p>}
          </div>
        </form>

        <div className="mt-8 border-t hairline pt-4">
          <button type="button" onClick={() => void reset()} className="text-[12px] text-muted transition hover:text-danger">
            {t('resetThisDevice')}
          </button>
        </div>
      </div>
    </div>
  );
}
