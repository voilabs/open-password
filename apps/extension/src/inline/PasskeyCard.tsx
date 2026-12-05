/**
 * Passkey kartı (kullanma: üstte ortada; kaydetme: sağ üstte): site bir passkey oluşturmak ya da onunla giriş
 * yapmak istediğinde gösterilir. Kullanıcının tıklaması = WebAuthn "kullanıcı mevcut" onayı.
 * Kapatmak/Esc = tarayıcının kendi passkey akışına (telefon, Windows Hello, anahtar) bırakmak.
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { t } from '../shared/i18n';
import { send, type PasskeyPrompt } from '../shared/messages';
import { Avatar } from '../ui/brand';
import { Spinner, useTransientError } from '../ui/ui';
import { CardHeader, DoneRow, FieldRow, MasterField, Shell, VaultPicker, btnOutline, btnPrimary, cardBox, close, groupBox, useEscape } from './common';

export function PasskeyIcon({ size = 15 }: { size?: number }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="4" />
      <path d="M3 21a6 6 0 0 1 9.5-4.9" />
      <circle cx="17.5" cy="14.5" r="2.5" />
      <path d="M17.5 17v4.5l1.5-1-1.5-1.2" />
    </svg>
  );
}

type Action = 'approve' | 'fallback' | 'cancel';

export function PasskeyCard(): JSX.Element {
  const [prompt, setPrompt] = useState<PasskeyPrompt | null>(null);
  const [pw, setPw] = useState('');
  const [vaultId, setVaultId] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [err, setErr] = useTransientError();

  const load = useCallback((): void => {
    send('inline:passkey-state', {}).then(
      (p) => {
        if (!p) return close();
        setPrompt(p);
        setVaultId((cur) => cur || p.vaultId);
      },
      () => close(),
    );
  }, []);
  useEffect(load, [load]);

  const respond = useCallback(
    async (action: Action, credentialId?: string): Promise<void> => {
      setBusy(credentialId ?? action);
      setErr('');
      try {
        await send('inline:passkey-respond', { action, ...(credentialId ? { credentialId } : {}), ...(vaultId ? { vaultId } : {}) });
        if (action === 'approve') {
          setDone(true);
          setTimeout(() => close(false, true), 900);
        } else close(false, true);
      } catch (e) {
        setErr((e as Error).message);
        setBusy(null);
      }
    },
    [vaultId],
  );
  const fallback = useCallback(() => void respond('fallback'), [respond]);
  useEscape(fallback);

  const unlock = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy('unlock');
    setErr('');
    try {
      await send('inline:unlock', { masterPassword: pw });
      setPw('');
      load();
    } catch (e2) {
      setErr((e2 as Error).message);
      setPw('');
    } finally {
      setBusy(null);
    }
  };

  if (!prompt) return <Shell>{null}</Shell>;
  const site = prompt.rpId.replace(/^www\./, '');

  const create = prompt.kind === 'create';
  const title = create ? t('pkSavePrompt') : t('pkSignInTitle');

  let body: JSX.Element;
  if (done) {
    body = <DoneRow text={create ? t('pkSavedToVault') : t('pkSignedIn')} sub={site} />;
  } else if (prompt.status === 'locked') {
    body = (
      <form onSubmit={(e) => void unlock(e)}>
        <CardHeader title={title} sub={t('pkVaultLocked', site)} onClose={fallback} />
        <div className="flex">
          <MasterField value={pw} onChange={setPw} busy={busy === 'unlock'} placeholder={t('pkMasterPwPlaceholder')} />
        </div>
      </form>
    );
  } else if (create) {
    body = (
      <>
        <CardHeader title={title} onClose={fallback} />
        <div className={groupBox}>
          <div className="op-shape flex items-center gap-3 rounded-full bg-line/[0.05] py-2 pl-2 pr-5">
            <Avatar name={site} url={prompt.origin} size={40} />
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] text-muted">{t('inlineSite')}</span>
              <span className="block truncate text-[16px] font-semibold text-fg">{prompt.rpName || site}</span>
            </span>
            <span className="text-muted">
              <PasskeyIcon size={18} />
            </span>
          </div>
          <FieldRow label={t('inlineAccount')}>
            <span className="truncate">{prompt.userName || '—'}</span>
          </FieldRow>
          <VaultPicker vaults={prompt.vaults} value={vaultId} onChange={setVaultId} />
        </div>
        <p className="mt-2.5 px-1 text-[12px] leading-snug text-muted">{t('pkSaveDescription')}</p>
        <div className="mt-3 flex items-center gap-2">
          <button type="button" onClick={fallback} disabled={busy !== null} className={btnOutline}>
            {t('pkUseAnotherDevice')}
          </button>
          <button type="button" onClick={() => void respond('approve')} disabled={busy !== null} className={`${btnPrimary} h-10 flex-1`}>
            {busy === 'approve' ? <Spinner /> : t('save')}
          </button>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <CardHeader title={title} sub={site} onClose={fallback} />
        <div className={groupBox}>
          {prompt.accounts.map((a) => (
            <button
              key={a.credentialId}
              type="button"
              onClick={() => void respond('approve', a.credentialId)}
              disabled={busy !== null}
              className="op-shape flex w-full items-center gap-3 rounded-full bg-line/[0.05] py-2 pl-2 pr-4 text-left transition-colors hover:bg-line/[0.09] disabled:opacity-60"
            >
              <Avatar name={a.userName || a.title} size={32} circle />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px] font-medium text-fg">{a.userName || a.title}</div>
                <div className="truncate text-[12px] text-muted">{a.title}</div>
              </div>
              {busy === a.credentialId ? <Spinner /> : <span className="text-muted"><PasskeyIcon /></span>}
            </button>
          ))}
          {prompt.accounts.length === 0 && <p className="rounded-full bg-line/[0.05] px-5 py-3 text-[12px] text-muted">{t('pkNoPasskeyForSite')}</p>}
        </div>
        <button type="button" onClick={fallback} disabled={busy !== null} className={`mt-3 w-full ${btnOutline}`}>
          {t('pkUseAnotherDeviceOrKey')}
        </button>
      </>
    );
  }

  return (
    <Shell>
      <div className={cardBox}>
        {body}
        {err && <p className="mt-2 px-2 text-[12px] text-danger">{err}</p>}
      </div>
    </Shell>
  );
}
