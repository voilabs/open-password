/**
 * Passkey kartı (kullanma: üstte ortada; kaydetme: sağ üstte): site bir passkey oluşturmak ya da onunla giriş
 * yapmak istediğinde gösterilir. Kullanıcının tıklaması = WebAuthn "kullanıcı mevcut" onayı.
 * Kapatmak/Esc = tarayıcının kendi passkey akışına (telefon, Windows Hello, anahtar) bırakmak.
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { t } from '../shared/i18n';
import { send, type PasskeyPrompt } from '../shared/messages';
import { Avatar } from '../ui/brand';
import { IconCheck, IconChevronDown } from '../ui/icons';
import { Spinner, useTransientError } from '../ui/ui';
import { AccountPicker, CardHeader, CloseButton, Collapse, FieldRow, MasterField, SABER_MS, Saber, ScrollList, Shell, TopCard, VaultPicker, btnOutline, btnPrimary, cardBox, close, footBtn, groupBox, surface, useEscape } from './common';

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
  // create: the existing entry to attach the passkey to, or 'new' ('' until the prompt arrives)
  const [entryId, setEntryId] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [expanded, setExpanded] = useState(false); // giriş: diğer hesaplar listesi açık mı
  const [chosen, setChosen] = useState<string | null>(null);
  const [err, setErr] = useTransientError();

  const load = useCallback((): void => {
    send('inline:passkey-state', {}).then(
      (p) => {
        if (!p) return close();
        setPrompt(p);
        setVaultId((cur) => cur || p.vaultId);
        if (p.kind === 'create' && p.status === 'unlocked') setEntryId((cur) => cur || (p.suggestedEntryId ?? 'new'));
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
        await send('inline:passkey-respond', {
          action,
          ...(credentialId ? { credentialId } : {}),
          ...(vaultId ? { vaultId } : {}),
          ...(entryId ? { entryId } : {}),
        });
        if (action === 'approve') {
          setExpanded(false);
          // Bildirim yerine kart yerinde kalır; kenarında mor ışık bir tur döner, sonra kart kapanır
          setDone(true);
          setTimeout(() => close(false, true), SABER_MS);
        } else close(false, true);
      } catch (e) {
        setErr((e as Error).message);
        setBusy(null);
      }
    },
    [vaultId, entryId],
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
  const title = t('pkSavePrompt');

  /**
   * Passkey ile giriş: doldurma kartı gibi üstte ortada tek satırlık hap.
   * Birden çok hesap varsa "Diğer hesaplar" altından açılır; başka cihaz seçeneği hep altta durur.
   */
  function renderSignIn(): JSX.Element {
    const p = prompt!;
    const pill = (content: React.ReactNode): JSX.Element => (
      <div className={`animate-in relative flex w-full items-center gap-3 rounded-full py-2 pl-2 pr-2.5 ${surface}`}>{content}</div>
    );
    const siteIcon = <Avatar name={site} url={p.origin} size={36} circle />;

    if (p.status === 'locked') {
      return (
        <Shell>
          {pill(
            <form onSubmit={(e) => void unlock(e)} className="flex w-full items-center gap-3">
              {siteIcon}
              <MasterField value={pw} onChange={setPw} busy={busy === 'unlock'} placeholder={t('pkMasterPwPlaceholder')} />
              <CloseButton onClick={fallback} />
            </form>,
          )}
          {err && <p className={`animate-in rounded-full px-4 py-1.5 text-xs text-danger ${surface}`}>{err}</p>}
        </Shell>
      );
    }

    const first = p.accounts.find((a) => a.credentialId === chosen) ?? p.accounts[0];
    const rest = p.accounts.filter((a) => a !== first);
    // Alt bölüm ana kartla tek parça: solda diğer hesaplar, sağda başka cihaz; liste aynı yüzeyde açılır
    const footer = first ? (
      <>
        <div className="flex items-center gap-1">
          {rest.length > 0 && (
            <button type="button" onClick={() => setExpanded((x) => !x)} aria-expanded={expanded} disabled={busy !== null} className={footBtn}>
              {t('inlineOtherAccounts', rest.length)}
              <IconChevronDown size={12} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
            </button>
          )}
          <button type="button" onClick={fallback} disabled={busy !== null} title={t('pkUseAnotherDeviceOrKey')} className={`${footBtn} ml-auto`}>
            {t('pkUseAnotherDevice')}
          </button>
        </div>
        {rest.length > 0 && (
          <Collapse open={expanded}>
          <div className="pt-0.5">
            <ScrollList max={300}>
            {p.accounts.map((a) => {
              const active = a === first;
              return (
                <button
                  key={a.credentialId}
                  type="button"
                  disabled={busy !== null}
                  onClick={() => {
                    setChosen(a.credentialId);
                    void respond('approve', a.credentialId);
                  }}
                  className={`flex w-full items-center gap-3 rounded-full py-1.5 pl-1.5 pr-3 text-left transition hover:bg-line/[0.06] ${active ? 'bg-line/[0.05]' : ''}`}
                >
                  <Avatar name={a.userName || a.title} size={30} circle />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px] font-medium text-fg">{a.userName || a.title}</div>
                    <div className="truncate text-xs text-muted">{a.title}</div>
                  </div>
                  {busy === a.credentialId ? <Spinner /> : active && <IconCheck size={15} className="shrink-0 text-accent" />}
                </button>
              );
            })}
            </ScrollList>
          </div>
          </Collapse>
        )}
      </>
    ) : undefined;
    return (
      <Shell>
        <TopCard
          footer={footer}
          row={
            <>
              {siteIcon}
              <div className="min-w-0 flex-1">
                <div className="truncate font-display text-[16px] leading-tight text-fg">{site}</div>
                <div className="truncate text-[12px] text-muted">{first ? first.userName || first.title : t('pkNoPasskeyForSite')}</div>
              </div>
              {first ? (
                <button
                  type="button"
                  onClick={() => void respond('approve', first.credentialId)}
                  disabled={busy !== null}
                  className={`${btnPrimary} ${done ? 'disabled:!opacity-100' : ''}`}
                >
                  {done ? <IconCheck size={15} /> : busy === first.credentialId ? <Spinner /> : <PasskeyIcon />}
                  {t('signIn')}
                </button>
              ) : (
                <button type="button" onClick={fallback} disabled={busy !== null} className={btnPrimary}>
                  {t('pkUseAnotherDevice')}
                </button>
              )}
              <CloseButton onClick={fallback} />
              {done && <Saber />}
              <span className="sr-only" role="status">
                {done ? t('pkSignedIn') : ''}
              </span>
            </>
          }
        />
        {err && <p className={`animate-in rounded-full px-4 py-1.5 text-xs text-danger ${surface}`}>{err}</p>}
      </Shell>
    );
  }

  // Düz fonksiyon olarak çağrılır: bileşen olsaydı her çizimde yeniden kurulur, alan odağını kaybederdi
  if (!create) return renderSignIn();

  let body: JSX.Element;
  if (prompt.status === 'locked') {
    body = (
      <form onSubmit={(e) => void unlock(e)}>
        <CardHeader title={title} sub={t('pkVaultLocked', site)} onClose={fallback} />
        <div className="flex">
          <MasterField value={pw} onChange={setPw} busy={busy === 'unlock'} placeholder={t('pkMasterPwPlaceholder')} />
        </div>
      </form>
    );
  } else {
    body = (
      <>
        <CardHeader title={title} onClose={fallback} />
        <div className={groupBox}>
          <div className="op-shape flex items-center gap-3 rounded-full bg-line/[0.05] py-2 pl-2 pr-5">
            <Avatar name={site} url={prompt.origin} size={40} />
            <span className="min-w-0 flex-1">
              <span className="block text-[11px] text-muted">{t('inlineSite')}</span>
              <span className="block truncate font-display text-[18px] leading-tight text-fg">{prompt.rpName || site}</span>
            </span>
            <span className="text-muted">
              <PasskeyIcon size={18} />
            </span>
          </div>
          <FieldRow label={t('inlineAccount')}>
            <span className="truncate">{prompt.userName || '—'}</span>
          </FieldRow>
          <AccountPicker candidates={prompt.candidates} value={entryId} onChange={setEntryId} disabled={busy !== null} />
          {(entryId === 'new' || prompt.candidates.length === 0) && <VaultPicker vaults={prompt.vaults} value={vaultId} onChange={setVaultId} />}
        </div>
        <p className="mt-2.5 px-1 text-[12px] leading-snug text-muted">
          {entryId && entryId !== 'new' ? t('pkAttachDescription') : t('pkSaveDescription')}
        </p>
        <div className="mt-3 flex items-center gap-2">
          <button type="button" onClick={fallback} disabled={busy !== null} className={btnOutline}>
            {t('pkUseAnotherDevice')}
          </button>
          <button type="button" onClick={() => void respond('approve')} disabled={busy !== null} className={`${btnPrimary} h-10 flex-1 ${done ? 'disabled:!opacity-100' : ''}`}>
            {busy === 'approve' ? done ? <IconCheck size={16} /> : <Spinner /> : t('save')}
          </button>
        </div>
      </>
    );
  }

  return (
    <Shell>
      <div className={cardBox}>
        {body}
        {err && <p className="mt-2 px-2 text-[12px] text-danger">{err}</p>}
        {done && <Saber />}
        <span className="sr-only" role="status">
          {done ? t('pkSavedToVault') : ''}
        </span>
      </div>
    </Shell>
  );
}
