import { useEffect, useState } from 'react';
import { t } from '../../shared/i18n';
import { send, type StateInfo } from '../../shared/messages';
import { vaultDot } from '../../ui/brand';
import { Button, ErrorText, Modal, PasswordInput, Select, Spinner, useTransientError } from '../../ui/ui';

/** Her adımın "İleri" düğmesi bu kadar saniye sonra açılır. */
const WAIT_SECONDS = 10;

function useCountdown(key: unknown): number {
  const [left, setLeft] = useState(WAIT_SECONDS);
  useEffect(() => {
    setLeft(WAIT_SECONDS);
    const id = setInterval(() => setLeft((s) => (s <= 1 ? (clearInterval(id), 0) : s - 1)), 1000);
    return () => clearInterval(id);
  }, [key]);
  return left;
}

/**
 * Kasayı boşaltma sihirbazı (3 adım):
 *  1) uyarı ve kasa seçimi · 2) kasa adını yazarak onay · 3) ana şifre ile son onay.
 * Her adımda ilerleme düğmesi 10 sn sonra açılır.
 */
export function EmptyVaultWizard({
  open,
  state,
  onClose,
  onDone,
}: {
  open: boolean;
  state: StateInfo;
  onClose: () => void;
  onDone: (s: StateInfo) => void;
}): JSX.Element | null {
  const openVaults = state.vaults.filter((v) => v.open);
  const [step, setStep] = useState(0);
  const [vaultId, setVaultId] = useState(state.activeVault);
  const [typed, setTyped] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useTransientError();
  const left = useCountdown(open ? step : -1);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setTyped('');
    setPw('');
    setVaultId(openVaults.some((v) => v.id === state.activeVault) ? state.activeVault : (openVaults[0]?.id ?? state.activeVault));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const vault = state.vaults.find((v) => v.id === vaultId);
  const vIndex = state.vaults.findIndex((v) => v.id === vaultId);
  if (!vault) return null;

  const run = async (): Promise<void> => {
    setBusy(true);
    setErr('');
    try {
      const st = await send('emptyVault', { vaultId, masterPassword: pw, confirmName: typed });
      onDone(st);
    } catch (e) {
      setErr((e as Error).message);
      setPw('');
    } finally {
      setBusy(false);
    }
  };

  const waitLabel = (label: string): string => (left > 0 ? `${label} (${left})` : label);
  const steps = [t('emptyStepWarn'), t('emptyStepName'), t('emptyStepPassword')];

  return (
    <Modal open={open} onClose={() => !busy && onClose()} label={t('emptyVaultTitle')} width={460}>
      <div className="p-6">
        <div className="flex items-center gap-2 text-[12px] text-muted">
          {steps.map((s, i) => (
            <span key={s} className={`flex items-center gap-1.5 ${i === step ? 'text-danger' : ''}`}>
              <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${i <= step ? 'bg-danger/15 text-danger' : 'bg-line/[0.06]'}`}>{i + 1}</span>
              {s}
              {i < steps.length - 1 && <span className="mx-1 text-line/40">—</span>}
            </span>
          ))}
        </div>

        <h2 className="mt-5 text-[20px] font-semibold tracking-tight text-danger">{t('emptyVaultTitle')}</h2>

        {step === 0 && (
          <div className="mt-3 space-y-3 text-[13px] leading-relaxed">
            {openVaults.length > 1 && (
              <Select<string>
                fullWidth
                align="left"
                ariaLabel={t('inlineVault')}
                value={vaultId}
                onChange={setVaultId}
                options={openVaults.map((v) => ({ value: v.id, label: v.name }))}
              />
            )}
            <div className="flex items-center gap-2 rounded-full bg-line/[0.05] px-4 py-2.5">
              <span className={`h-2.5 w-2.5 rounded-full ${vaultDot(vIndex)}`} aria-hidden />
              <span className="font-medium">{vault.name}</span>
              <span className="ml-auto font-mono text-[12px] text-muted">{t('vaultsCount', vault.count ?? 0)}</span>
            </div>
            <ul className="list-disc space-y-1.5 pl-5 text-muted">
              <li>{t('emptyWarn1')}</li>
              <li>{t('emptyWarn2')}</li>
              <li>{t('emptyWarn3')}</li>
            </ul>
          </div>
        )}

        {step === 1 && (
          <div className="mt-3 space-y-3 text-[13px]">
            <p className="text-muted">{t('emptyTypeName', vault.name)}</p>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoFocus
              spellCheck={false}
              autoComplete="off"
              placeholder={vault.name}
              className="h-10 w-full bg-line/[0.06] px-4 text-[14px] outline-none focus:ring-2 focus:ring-danger/40"
            />
          </div>
        )}

        {step === 2 && (
          <div className="mt-3 space-y-3 text-[13px]">
            <p className="text-muted">{t('emptyEnterPassword', vault.name)}</p>
            <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} autoFocus autoComplete="off" />
          </div>
        )}

        <ErrorText>{err}</ErrorText>

        <div className="mt-6 flex items-center justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={onClose}>
            {t('cancel')}
          </Button>
          {step < 2 ? (
            <Button variant="danger" disabled={left > 0 || (step === 1 && typed.trim() !== vault.name)} onClick={() => setStep((s) => s + 1)}>
              {waitLabel(t('emptyNext'))}
            </Button>
          ) : (
            <Button variant="danger" disabled={left > 0 || !pw || busy} onClick={() => void run()}>
              {busy ? <Spinner /> : waitLabel(t('emptyConfirm'))}
            </Button>
          )}
        </div>
      </div>
    </Modal>
  );
}
