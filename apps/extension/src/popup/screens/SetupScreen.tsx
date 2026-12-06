import { VaultSwitcher } from '../components/VaultSwitcher';
import { useState, type FormEvent } from 'react';
import { t } from '../../shared/i18n';
import { send, type StateInfo } from '../../shared/messages';
import { Logo } from '../../ui/brand';
import { IconShield } from '../../ui/icons';
import { Button, ErrorText, Field, PasswordInput, Spinner, useTransientError } from '../../ui/ui';
import { getStorageOptions, requestOriginPermission, useStorageForm } from '../components/StorageForm';
import { LinkCodeForm } from '../components/DeviceLink';

/** İlk kurulum: iki panelli modern düzen (sol: depolama seçimi, sağ: yapılandırma + master password). */
export function SetupScreen({ state, onDone }: { state: StateInfo; onDone: () => void }): JSX.Element {
  const form = useStorageForm('github');
  const [createNew, setCreateNew] = useState(true);
  const [linkMode, setLinkMode] = useState(false);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useTransientError();

  const isNew = form.kind === 'local' || createNew;
  const storageOptions = getStorageOptions();
  const activeOption = storageOptions.find((o) => o.kind === form.kind);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (linkMode) return; // bağlantı kodu formu kendi düğmesiyle çalışır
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

  return (
    <form onSubmit={submit} className="flex h-full gap-2 p-2">
      {/* Sol sütun: Marka + Depolama seçici */}
      <aside className="panel-muted relative flex w-[296px] shrink-0 flex-col justify-between overflow-hidden py-5">
        <div className="relative space-y-5">
          <div className="flex items-center gap-3 px-5">
            <Logo size={40} />
            <div>
              <h1 className="text-[16px] font-semibold tracking-tight">{t('extName')}</h1>
              <p className="text-[12px] text-muted">{t('setupZeroKnowledge')}</p>
            </div>
          </div>
          {state.vaults.length > 1 && (
            <div className="flex items-center gap-2 px-5">
              <VaultSwitcher state={state} onChanged={onDone} />
              {state.activeVault !== 'default' && (
                <button
                  type="button"
                  onClick={() => void send('vaults:remove', { id: state.activeVault }).then(onDone)}
                  className="h-9 px-3 text-[12px] text-muted transition hover:bg-line/[0.05] hover:text-fg"
                >
                  {t('vaultsCancelAdd')}
                </button>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="px-5 text-[12px] font-medium text-muted">{t('setupStorageLocation')}</div>
            <div role="radiogroup">
              {storageOptions.map((o) => {
                const active = o.kind === form.kind && !linkMode;
                return (
                  <button
                    key={o.kind}
                    type="button"
                    onClick={() => {
                      form.setKind(o.kind);
                      setLinkMode(false);
                    }}
                    role="radio"
                    aria-checked={active && !linkMode}
                    className={`relative flex h-14 w-full items-center gap-3 px-5 text-left outline-none transition-colors focus-visible:bg-line/[0.06] ${
                      active ? 'bg-accent/[0.10]' : 'hover:bg-line/[0.04]'
                    }`}
                  >
                    {/* Seçili satır: soldan tam boy vurgu çizgisi */}
                    <span
                      aria-hidden
                      className={`absolute inset-y-0 left-0 w-[3px] bg-accent transition-opacity ${active ? 'opacity-100' : 'opacity-0'}`}
                    />
                    <span
                      className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl transition ${
                        active ? 'bg-accent text-white' : 'bg-line/[0.06] text-muted'
                      }`}
                    >
                      {o.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-medium leading-tight">{o.title}</div>
                      <div className="truncate text-[12px] text-muted">{o.sub}</div>
                    </div>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setLinkMode(true)}
                aria-pressed={linkMode}
                className={`relative flex h-11 w-full items-center gap-3 px-5 text-left text-[13px] font-medium outline-none transition-colors focus-visible:bg-line/[0.06] ${
                  linkMode ? 'bg-accent/[0.10] text-fg' : 'text-muted hover:bg-line/[0.04] hover:text-fg'
                }`}
              >
                <span aria-hidden className={`absolute inset-y-0 left-0 w-[3px] bg-accent transition-opacity ${linkMode ? 'opacity-100' : 'opacity-0'}`} />
                {t('linkHaveCode')}
              </button>
            </div>
          </div>
        </div>

        <div className="relative mx-5 rounded-2xl border hairline bg-elevated/60 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
          <span className="font-medium text-fg">AES-256-GCM · PBKDF2</span>
          <br />
          {t('setupCryptoNote')}
        </div>
      </aside>

      {/* Sağ sütun: Yapılandırma + Master Password */}
      {linkMode ? (
        <main className="panel animate-in flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="border-b hairline px-6 py-4">
            <h2 className="text-[17px] font-semibold tracking-tight">{t('linkHaveCode')}</h2>
            <p className="text-[12px] text-muted">{t('linkSetupSub')}</p>
          </div>
          <div className="scrollbar-thin flex-1 overflow-y-auto px-6 py-5">
            <LinkCodeForm onDone={onDone} />
          </div>
        </main>
      ) : (
      <main className="panel animate-in flex min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 border-b hairline px-6 py-4">
          <div>
            <h2 className="text-[17px] font-semibold tracking-tight">{t('setupTitle', activeOption?.title ?? '')}</h2>
            <p className="text-[12px] text-muted">{activeOption?.sub}</p>
          </div>
          {form.kind !== 'local' && (
            <div className="grid grid-cols-2 rounded-xl bg-line/[0.06] p-1 text-[12px] font-medium">
              {[true, false].map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  onClick={() => setCreateNew(v)}
                  className={`rounded-lg px-3 py-1.5 transition ${
                    createNew === v ? 'bg-elevated text-fg shadow-sm' : 'text-muted hover:text-fg'
                  }`}
                >
                  {v ? t('setupNewVault') : t('setupExistingVault')}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <div key={form.kind} className="animate-tab">
            {form.fields}
          </div>

          <div className="border-t hairline pt-4 space-y-3.5">
            <Field label={t('pkMasterPwPlaceholder')} hint={t('setupMasterPwHint')}>
              <PasswordInput value={pw} onChange={(e) => setPw(e.target.value)} minLength={12} required />
            </Field>
            {isNew && (
              <Field label={t('setupMasterPwConfirm')}>
                <PasswordInput value={pw2} onChange={(e) => setPw2(e.target.value)} minLength={12} required />
              </Field>
            )}
            {isNew && (
              <div className="flex gap-2.5 rounded-2xl border border-amber-400/20 bg-amber-400/10 p-3 text-[12px] leading-snug text-amber-700 dark:text-amber-300">
                <IconShield size={16} className="mt-0.5 shrink-0" />
                <span>{t('setupMasterPwWarning')}</span>
              </div>
            )}
          </div>
          <ErrorText>{err}</ErrorText>
        </div>

        <div className="flex items-center justify-end border-t hairline bg-elevated/90 px-6 py-3.5">
          <Button type="submit" className="min-w-[160px]" disabled={busy}>
            {busy ? (
              <>
                <Spinner /> {t('setupDerivingKey')}
              </>
            ) : isNew ? (
              t('setupCreateVault')
            ) : (
              t('setupConnectVault')
            )}
          </Button>
        </div>
      </main>
      )}
    </form>
  );
}
