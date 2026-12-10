import { VaultSwitcher } from '../components/VaultSwitcher';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t } from '../../shared/i18n';
import { send, type StateInfo } from '../../shared/messages';
import { Logo } from '../../ui/brand';
import { IconArrowLeft, IconCheck, IconChevronDown, IconShield } from '../../ui/icons';
import { ErrorText, Field, PasswordInput, Spinner, useTransientError } from '../../ui/ui';
import { getStorageOptions, requestOriginPermission, useStorageForm } from '../components/StorageForm';
import { LinkCodeForm } from '../components/DeviceLink';

type Step = 0 | 1 | 2;

/**
 * İlk kurulum: her ekranda tek soru, ortada dar bir sütun.
 *  1) Kasa nerede dursun? (bir satıra tıklamak doğrudan ilerler)
 *  2) Depolamaya bağlan (ya da başka cihazdan bağlantı kodu)
 *  3) Master password
 * Tek bir <form>: "Devam" formu gönderir; tarayıcı yalnızca ekrandaki adımın zorunlu alanlarını doğrular.
 * Alan değerleri useStorageForm'da tutulur; geri dönünce kaybolmaz.
 */
export function SetupScreen({ state, onDone }: { state: StateInfo; onDone: () => void }): JSX.Element {
  const form = useStorageForm('github');
  // Yalnızca geliştirme önizlemesi: ?step=1 gibi bir adımla açılır (üretim derlemesinde silinir)
  const [step, setStep] = useState<Step>(() => (import.meta.env.DEV ? (Math.min(2, Number(new URLSearchParams(location.search).get('step')) || 0) as Step) : 0));
  const [createNew, setCreateNew] = useState(true);
  const [linkMode, setLinkMode] = useState(() => import.meta.env.DEV && new URLSearchParams(location.search).get('link') === '1');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useTransientError();
  const bodyRef = useRef<HTMLDivElement>(null);

  const isNew = form.kind === 'local' || createNew;
  const storageOptions = getStorageOptions();
  const activeOption = storageOptions.find((o) => o.kind === form.kind);
  const total = linkMode ? 2 : 3;
  const last = (total - 1) as Step;

  // Her adımda ilk alana odaklan
  useEffect(() => {
    if (step === 0) return;
    bodyRef.current?.querySelector<HTMLElement>('input:not([type="hidden"]), textarea')?.focus({ preventScroll: true });
  }, [step, linkMode]);

  const go = (next: Step): void => {
    setErr('');
    setStep(next);
  };

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (step < last) return go((step + 1) as Step);
    if (linkMode) return; // bağlantı kodu formu kendi düğmeleriyle çalışır
    setErr('');
    if (isNew && pw !== pw2) return setErr(t('setupPasswordsMismatch'));
    const permission = requestOriginPermission(form.permissionOrigin()); // tıklamayla aynı anda
    setBusy(true);
    void permission
      .then(async () => {
        await send('setup', { storage: form.config(), masterPassword: pw, createNew: isNew });
        onDone();
      })
      .catch((e2: Error) => setErr(e2.message))
      .finally(() => setBusy(false));
  };

  const heading =
    step === 0
      ? t('setupStorageHeading')
      : linkMode
        ? t('linkHaveCode')
        : step === 1
          ? t('setupTitle', activeOption?.title ?? '')
          : isNew
            ? t('setupPasswordHeadingNew')
            : t('setupPasswordHeadingExisting');
  const lead =
    step === 0
      ? t('setupStorageLead')
      : linkMode
        ? t('linkSetupSub')
        : step === 1
          ? form.kind === 'local'
            ? activeOption?.sub
            : t('setupConnectLead')
          : isNew
            ? t('setupPasswordLeadNew')
            : t('setupPasswordLeadExisting');

  return (
    <form onSubmit={submit} className="flex h-full flex-col bg-bg">
      {/* Üst çubuk: geri (ya da logo) · ilerleme · kasa seçici */}
      <header className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-4">
        <div className="flex items-center">
          {step > 0 ? (
            <button
              type="button"
              onClick={() => go((step - 1) as Step)}
              disabled={busy}
              aria-label={t('setupBack')}
              title={t('setupBack')}
              className="group grid h-9 w-9 place-items-center text-muted transition-colors hover:bg-surface hover:text-fg disabled:opacity-40"
            >
              <IconArrowLeft size={16} className="transition-transform duration-200 ease-spring group-hover:-translate-x-0.5" />
            </button>
          ) : (
            <Logo size={26} />
          )}
        </div>

        <div className="flex items-center gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={total} aria-valuenow={step + 1} aria-label={t('setupStepCount', step + 1, total)}>
          {Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              className={`h-1 rounded-full transition-[width,background-color] duration-300 ease-spring ${
                i === step ? 'w-6 bg-accent' : i < step ? 'w-3 bg-fg/40' : 'w-3 bg-line/15'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-end gap-1">
          {state.vaults.length > 1 && (
            <>
              {state.activeVault !== 'default' && (
                <button
                  type="button"
                  onClick={() => void send('vaults:remove', { id: state.activeVault }).then(onDone)}
                  className="h-9 px-3 text-[12px] text-muted transition hover:bg-surface hover:text-fg"
                >
                  {t('vaultsCancelAdd')}
                </button>
              )}
              <VaultSwitcher state={state} onChanged={onDone} align="right" />
            </>
          )}
        </div>
      </header>

      {/* Ortadaki dar sütun */}
      <div ref={bodyRef} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-6">
        <div key={`${step}-${linkMode}`} className="animate-step mx-auto w-full max-w-[400px] pb-6 pt-5">
          <div className="text-center">
            <h1 className="font-display text-[32px] leading-[1] tracking-[-0.045em]">{heading}</h1>
            {lead && <p className="mx-auto mt-3 max-w-[360px] text-[13px] leading-relaxed text-muted">{lead}</p>}
          </div>

          <div className="mt-7">
            {step === 0 && (
              <>
                <div role="list" aria-label={t('setupStorageLocation')} className="op-shape overflow-hidden rounded-2xl border hairline bg-elevated">
                  {storageOptions.map((o, i) => {
                    const active = !linkMode && o.kind === form.kind;
                    return (
                      <button
                        key={o.kind}
                        type="button"
                        role="listitem"
                        onClick={() => {
                          form.setKind(o.kind);
                          setLinkMode(false);
                          go(1);
                        }}
                        className={`op-shape group flex w-full items-center gap-3.5 px-4 py-3 text-left transition-colors hover:bg-line/[0.04] focus-visible:bg-line/[0.04] focus-visible:outline-none ${
                          i > 0 ? 'border-t hairline' : ''
                        }`}
                      >
                        <span className={`shrink-0 transition-colors ${active ? 'text-accent' : 'text-muted group-hover:text-fg'}`}>{o.icon}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[14px] font-medium leading-tight">{o.title}</span>
                          <span className="mt-0.5 block truncate text-[12px] text-muted">{o.sub}</span>
                        </span>
                        {active ? (
                          <IconCheck size={15} className="shrink-0 text-accent" />
                        ) : (
                          <IconChevronDown size={15} className="shrink-0 -rotate-90 text-muted/60 transition-transform duration-200 ease-spring group-hover:translate-x-0.5" />
                        )}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-5 text-center text-[13px] text-muted">
                  {t('setupLinkSub')} ·{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setLinkMode(true);
                      go(1);
                    }}
                    className="font-medium text-accent underline-offset-4 hover:underline"
                  >
                    {t('linkHaveCode')}
                  </button>
                </p>
              </>
            )}

            {step === 1 && linkMode && <LinkCodeForm onDone={onDone} />}

            {step === 1 && !linkMode && (
              <div className="space-y-4">
                {form.kind !== 'local' && (
                  <div className="grid grid-cols-2 gap-1 rounded-full bg-surface p-1 text-[13px] font-medium" role="radiogroup">
                    {[true, false].map((v) => (
                      <button
                        key={String(v)}
                        type="button"
                        role="radio"
                        aria-checked={createNew === v}
                        onClick={() => setCreateNew(v)}
                        className={`h-8 transition-colors ${createNew === v ? 'bg-elevated text-fg shadow-[0_1px_2px_rgb(0_0_0/0.1)]' : 'text-muted hover:text-fg'}`}
                      >
                        {v ? t('setupNewVault') : t('setupExistingVault')}
                      </button>
                    ))}
                  </div>
                )}
                {form.fields}
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <Field label={t('pkMasterPwPlaceholder')} hint={t('setupMasterPwHint')}>
                  <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} minLength={12} required />
                </Field>
                {isNew && (
                  <Field label={t('setupMasterPwConfirm')}>
                    <PasswordInput value={pw2} onChange={(e) => setPw2(e.target.value)} minLength={12} required />
                  </Field>
                )}
                {isNew && (
                  <p className="flex gap-2 text-[12px] leading-snug text-muted">
                    <IconShield size={14} className="mt-px shrink-0 text-warn" />
                    <span>{t('setupMasterPwWarning')}</span>
                  </p>
                )}
              </div>
            )}

            {err && (
              <div className="mt-4">
                <ErrorText>{err}</ErrorText>
              </div>
            )}

            {step > 0 && !linkMode && (
              <button
                type="submit"
                disabled={busy}
                className="btn-primary group mt-6 flex h-12 w-full items-center justify-center gap-2 text-[14px] font-medium active:scale-[.99] disabled:opacity-50"
              >
                {busy ? (
                  <>
                    <Spinner /> {t('setupDerivingKey')}
                  </>
                ) : step < last ? (
                  <>
                    {t('setupNext')}
                    <IconArrowLeft size={15} className="rotate-180 transition-transform duration-200 ease-spring group-hover:translate-x-1" />
                  </>
                ) : isNew ? (
                  t('setupCreateVault')
                ) : (
                  t('setupConnectVault')
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      <footer className="shrink-0 pb-4 text-center text-[11px] text-muted">
        <span className="font-mono">AES-256-GCM · Argon2id</span> · {t('setupCryptoNote')}
      </footer>
    </form>
  );
}
