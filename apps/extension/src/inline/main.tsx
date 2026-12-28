/**
 * Sayfa içi kartlar. Web sayfasına gömülü İZOLE bir eklenti iframe'inde çalışır:
 * sayfa buradaki başlıkları, kullanıcı adlarını veya master password girişini okuyamaz.
 *
 *  ?mode=fill → üstte ortada hap şeklinde "Giriş yap" kartı
 *  ?mode=save → sağ üstte "Kaydedilsin mi?" kartı
 *  ?mode=menu → alandaki simgenin altında açılan menü (bkz. MenuCard)
 *  ?mode=passkey → üstte ortada passkey kaydetme / passkey ile giriş kartı
 */

import { StrictMode, useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { applyDocumentLocale, initI18n, t } from '../shared/i18n';
import { send, type InlineItem, type InlineState, type PendingSave } from '../shared/messages';
import { Avatar, Logo, vaultDot } from '../ui/brand';
import { IconCheck, IconChevronDown, IconLogin, IconMore, IconX } from '../ui/icons';
import { Spinner, useTransientError } from '../ui/ui';
import '../ui/theme.css';
import { loadSavedTheme } from '../ui/theme';

// Iframe öğesiyle aynı color-scheme (bkz. content.ts); eşleşmezse Chrome opak zemin boyar
document.documentElement.style.setProperty(
  'color-scheme',
  new URLSearchParams(location.search).get('cs') === 'dark' ? 'dark' : 'light',
  'important',
);
applyDocumentLocale();
document.title = t('extName');
loadSavedTheme();

import { AccountPicker, CloseButton, Collapse, LookalikeWarning, MasterField, SABER_MS, Saber, ScrollList, Shell, TopCard, VaultPicker, btnPrimary, close, footBtn, surface, useEscape } from './common';
import { GenerateCard } from './GenerateCard';
import { MenuCard } from './MenuCard';
import { OtpCard } from './OtpCard';
import { PasskeyCard } from './PasskeyCard';

const RAW_MODE = new URLSearchParams(location.search).get('mode');
const RAW_FIELD = new URLSearchParams(location.search).get('field');
const MODE = RAW_MODE === 'save' || RAW_MODE === 'passkey' || RAW_MODE === 'otp' || RAW_MODE === 'generate' || RAW_MODE === 'menu' ? RAW_MODE : 'fill';

// ---------------------------------------------------------------------------
// Doldurma: üstte ortada tam yuvarlak hap
// ---------------------------------------------------------------------------

type FillPhase = { kind: 'loading' } | { kind: 'ready'; state: InlineState } | { kind: 'error'; message: string };

function FillCard(): JSX.Element {
  const [phase, setPhase] = useState<FillPhase>({ kind: 'loading' });
  const [vf, setVf] = useState(''); // kasa süzgeci ('' = tümü)
  const [expanded, setExpanded] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  // Doldurma bitti: kart yerinde kalır, kenarında onay ışığı döner (totp = 2FA kodu panoya kopyalandı)
  const [done, setDone] = useState<{ totp: boolean } | null>(null);
  const [err, setErr] = useTransientError();
  useEscape(() => close());

  useEffect(() => {
    send('inline:state', {}).then(
      (state) => (state.status === 'unlocked' && state.items.length === 0 ? close() : setPhase({ kind: 'ready', state })),
      (e: Error) => setPhase({ kind: 'error', message: e.message }),
    );
  }, []);

  const fill = async (item: InlineItem): Promise<void> => {
    setBusy(true);
    setErr('');
    try {
      const r = await send('inline:fill', { entryId: item.id });
      if (!r.filled) throw new Error(t('inlineNoFields'));
      if (r.totp) await navigator.clipboard.writeText(r.totp).catch(() => undefined);
      setExpanded(false);
      setDone({ totp: r.totp !== null });
      // Kod kopyalandıysa alt satırdaki bilgiyi okumaya zaman kalsın
      setTimeout(() => close(false, true), r.totp ? SABER_MS + 600 : SABER_MS);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const unlock = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const state = await send('inline:unlock', { masterPassword: pw });
      setPw('');
      if (state.items.length === 0) return close();
      setPhase({ kind: 'ready', state });
    } catch (e2) {
      setErr((e2 as Error).message);
      setPw('');
    } finally {
      setBusy(false);
    }
  };

  const pill = (content: React.ReactNode): JSX.Element => (
    <div className={`animate-in relative flex w-full items-center gap-3 rounded-full py-2 pl-2 pr-2.5 ${surface}`}>{content}</div>
  );

  let body: JSX.Element;

  if (phase.kind === 'loading') {
    body = pill(
      <>
        <Logo size={40} />
        <Spinner />
      </>,
    );
  } else if (phase.kind === 'error') {
    body = pill(
      <>
        <Logo size={40} />
        <p className="flex-1 text-xs text-muted">{phase.message}</p>
        <CloseButton onClick={() => close()} />
      </>,
    );
  } else if (phase.state.status === 'locked') {
    body = pill(
      <form onSubmit={(e) => void unlock(e)} className="flex w-full items-center gap-3">
        <Avatar name={phase.state.host} url={`https://${phase.state.host}`} size={36} circle />
        <MasterField value={pw} onChange={setPw} busy={busy} placeholder={t('inlineUnlockPlaceholder', phase.state.host.replace(/^www\./, ''))} />
        <CloseButton onClick={() => close()} />
      </form>,
    );
  } else {
    const { state } = phase;
    const first = state.items.find((i) => i.id === chosen) ?? state.items[0];
    const rest = state.items.filter((i) => i !== first);
    const vaultTabs = [...new Map(state.items.filter((i) => i.vault).map((i) => [i.vault!.id, i.vault!])).values()].sort((a, b) => a.index - b.index);
    const shown = vf ? state.items.filter((i) => i.vault?.id === vf) : state.items;
    if (!first) return <Shell>{null}</Shell>;
    const host = state.host.replace(/^www\./, '');
    // Diğer hesaplar ana kartın altında, aynı yüzeyde açılır (ayrı bir kutu yerine)
    const footer =
      rest.length > 0 ? (
        <>
          <button type="button" onClick={() => setExpanded((x) => !x)} aria-expanded={expanded} disabled={done !== null} className={footBtn}>
            {t('inlineOtherAccounts', rest.length)}
            <IconChevronDown size={12} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>
          <Collapse open={expanded}>
            <div className="space-y-0.5 pt-0.5">
              {vaultTabs.length > 1 && (
                <div className="flex flex-wrap gap-1 px-1.5 pb-1.5" role="tablist">
                  {[{ id: '', name: t('vaultsAll'), index: -1 }, ...vaultTabs].map((v) => {
                    const sel = vf === v.id;
                    return (
                      <button
                        key={v.id || 'all'}
                        type="button"
                        role="tab"
                        aria-selected={sel}
                        onClick={() => setVf(v.id)}
                        className={`flex h-7 items-center gap-1.5 px-3 text-[12px] font-medium transition-colors ${
                          sel ? 'bg-fg text-bg' : 'bg-line/[0.06] text-fg hover:bg-line/[0.1]'
                        }`}
                      >
                        {v.index >= 0 && <span className={`h-2 w-2 rounded-full ${vaultDot(v.index)}`} aria-hidden />}
                        {v.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <ScrollList max={300}>
              {shown.map((it) => {
                const active = it.id === first.id;
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      setChosen(it.id);
                      void fill(it);
                    }}
                    className={`flex w-full items-center gap-3 rounded-full py-1.5 pl-1.5 pr-3 text-left transition hover:bg-line/[0.06] ${active ? 'bg-line/[0.05]' : ''}`}
                  >
                    {/* Aynı sitede favicon hep aynı; hesapları ayırt etmek için e-postanın harf avatarı */}
                    <Avatar name={it.username || it.title} size={30} circle />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-medium text-fg">{it.username || t('inlineNoUsername')}</div>
                      <div className="flex items-center gap-1.5 truncate text-xs text-muted">
                        <span className="truncate">{it.title}</span>
                        {it.vault && (
                          <>
                            <span aria-hidden>·</span>
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${vaultDot(it.vault.index)}`} aria-hidden />
                            <span className="truncate">{it.vault.name}</span>
                          </>
                        )}
                      </div>
                    </div>
                    {active && <IconCheck size={15} className="shrink-0 text-accent" />}
                  </button>
                );
              })}
              </ScrollList>
              <button type="button" onClick={() => close(true)} className={`${footBtn} w-full`}>
                {t('inlineHideForSession', host)}
              </button>
            </div>
          </Collapse>
        </>
      ) : undefined;
    body = (
      <TopCard
        footer={footer}
        row={
          <>
            <Avatar name={state.host} url={`https://${state.host}`} size={36} circle />
            <div className="min-w-0 flex-1">
              <div className="truncate font-display text-[16px] leading-tight text-fg">{host}</div>
              <div className="truncate text-[12px] text-muted">{done?.totp ? t('inlineTotpCopied') : first.username || first.title}</div>
            </div>
            <button
              type="button"
              onClick={() => void fill(first)}
              disabled={busy || done !== null}
              className={`${btnPrimary} ${done ? 'disabled:!opacity-100' : ''}`}
            >
              {done ? <IconCheck size={15} /> : busy ? <Spinner /> : <IconLogin size={15} />}
              {state.submits ? t('signIn') : t('fill')}
            </button>
            <CloseButton onClick={() => close()} />
            {done && <Saber />}
            <span className="sr-only" role="status">
              {done ? t('inlineFilled') : ''}
            </span>
          </>
        }
      />
    );
  }

  return (
    <Shell>
      {body}
      {err && <p className={`animate-in rounded-full px-4 py-1.5 text-xs text-danger ${surface}`}>{err}</p>}
    </Shell>
  );
}

// ---------------------------------------------------------------------------
// Kaydetme: sağ üstte kart
// ---------------------------------------------------------------------------

/** Title for a new entry: the host without "www." or a login prefix ("accounts.example.com" → "example.com"). */
const newTitle = (host: string): string => host.replace(/^www\./, '').replace(/^(accounts|login|auth|signin|id)\./, '');

function SaveCard(): JSX.Element {
  const [info, setInfo] = useState<PendingSave | null>(null);
  const [pw, setPw] = useState('');
  const [title, setTitle] = useState('');
  const [user, setUser] = useState('');
  const [email, setEmail] = useState('');
  const [vaultId, setVaultId] = useState('');
  // Existing entry to update, or 'new'
  const [entryId, setEntryId] = useState('new');
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useTransientError();

  const act = async (action: 'save' | 'dismiss' | 'never'): Promise<void> => {
    setBusy(true);
    setErr('');
    try {
      const r = await send('inline:save', {
        action,
        ...(action === 'save' && pw ? { masterPassword: pw } : {}),
        // A locked vault has no candidates yet: the background then picks the matching account itself
        ...(action === 'save' ? { edits: { title, username: user, email }, vaultId, ...(info?.status === 'unlocked' ? { entryId } : {}) } : {}),
      });
      if (r.saved) {
        setDone(true);
        setTimeout(() => close(), SABER_MS);
      } else close();
    } catch (e) {
      setErr((e as Error).message);
      setPw('');
      setBusy(false);
    }
  };
  useEscape(() => (menu ? setMenu(false) : void act('dismiss')));

  useEffect(() => {
    send('inline:pending', {}).then(
      (p) => {
        if (!p) return close();
        setInfo(p);
        // E-posta gibi görünen giriş: e-posta alanına; kullanıcı adı boş kalır (istenirse yazılır)
        if (p.username.includes('@')) setEmail(p.username);
        else setUser(p.username);
        setVaultId(p.vaultId);
        const pick = p.candidates.find((c) => c.id === p.suggestedEntryId);
        setEntryId(pick ? pick.id : 'new');
        setTitle(pick ? pick.title : newTitle(p.host));
      },
      () => close(),
    );
  }, []);

  if (!info) return <Shell>{null}</Shell>;
  const locked = info.status === 'locked';
  const chosen = info.candidates.find((c) => c.id === entryId);
  const updating = chosen !== undefined;
  const choose = (id: string): void => {
    setEntryId(id);
    const c = info.candidates.find((x) => x.id === id);
    // The title field shows the chosen entry's own title, so saving never renames it by accident
    setTitle(c ? c.title : newTitle(info.host));
    if (c) setVaultId(c.vaultId);
  };
  const site = info.host.replace(/^www\./, '');
  const enter = (e: React.KeyboardEvent): void => {
    if (e.key === 'Enter' && !(locked && !pw)) void act('save');
  };
  const field = 'op-shape w-full bg-transparent text-fg outline-none placeholder:text-muted';
  const roundBtn =
    'grid h-8 w-8 shrink-0 place-items-center rounded-full bg-line/[0.07] text-muted transition-colors hover:bg-line/[0.12] hover:text-fg';

  return (
    <Shell>
      <div className={`animate-in relative w-full rounded-[24px] p-3 ${surface}`}>
        {done && <Saber />}
        <span className="sr-only" role="status">
          {done ? (updating ? t('inlinePasswordUpdated') : t('inlineSavedToVault')) : ''}
        </span>
          <>
            {/* Başlık: marka · başlık · ⋮ · × */}
            <div className="flex items-center gap-2.5 px-1 pb-3">
              <Logo size={20} />
              <div className="min-w-0 flex-1 truncate font-display text-[18px] leading-tight text-fg">
                {updating ? t('inlineUpdateLogin') : t('inlineSaveLogin')}
              </div>
              <div className="relative">
                <button type="button" aria-label={t('inlineMoreOptions')} title={t('inlineMoreOptions')} onClick={() => setMenu((m) => !m)} className={roundBtn}>
                  <IconMore size={16} />
                </button>
                {menu && (
                  <div className="animate-in absolute right-0 top-10 z-10 w-48 space-y-0.5 rounded-[22px] border hairline bg-elevated p-1.5 text-[13px] shadow-pop">
                    <button
                      type="button"
                      onClick={() => void act('never')}
                      className="flex h-9 w-full items-center px-3 text-left text-fg transition-colors hover:bg-line/[0.07]"
                    >
                      {t('inlineNeverOnSite')}
                    </button>
                  </div>
                )}
              </div>
              <button type="button" aria-label={t('close')} title={t('closeWithEsc')} onClick={() => void act('dismiss')} className={roundBtn}>
                <IconX size={15} />
              </button>
            </div>

            {info.lookalike && <LookalikeWarning domain={info.lookalike} />}

            {/* Alan grubu: tek kart, ince ayraçlar */}
            <div className="op-group space-y-0.5">
              <label className="op-shape rounded-full bg-line/[0.07] flex items-center gap-3 py-2 pl-2 pr-5">
                <Avatar name={site} url={info.url} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block text-[11px] text-muted">{t('editorTitlePlaceholder')}</span>
                  <input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    onKeyDown={enter}
                    spellCheck={false}
                    autoComplete="off"
                    className={`${field} font-display text-[17px]`}
                  />
                </span>
              </label>
              <label className="op-shape rounded-full bg-line/[0.07] flex items-center px-5 py-2.5">
                <span className="w-[76px] shrink-0 text-[12px] text-muted">{t('detailUsername')}</span>
                <input
                  value={user}
                  onChange={(e) => setUser(e.target.value)}
                  onKeyDown={enter}
                  spellCheck={false}
                  autoComplete="off"
                  className={`${field} h-6 min-w-0 flex-1 text-[13px]`}
                />
              </label>
              <label className="op-shape rounded-full bg-line/[0.07] flex items-center px-5 py-2.5">
                <span className="w-[76px] shrink-0 text-[12px] text-muted">{t('detailEmail')}</span>
                <input
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={enter}
                  spellCheck={false}
                  autoComplete="off"
                  className={`${field} h-6 min-w-0 flex-1 text-[13px]`}
                />
              </label>
              <div className="op-shape rounded-full bg-line/[0.07] flex items-center px-5 py-2.5">
                <span className="w-[76px] shrink-0 text-[12px] text-muted">{t('inlinePasswordLabel')}</span>
                <span className="block h-6 flex-1 select-none text-[13px] leading-6 tracking-[0.15em] text-fg">••••••••••••</span>
              </div>
              <AccountPicker candidates={info.candidates} value={entryId} onChange={choose} disabled={busy} />
              {!updating && <VaultPicker vaults={info.vaults} value={vaultId} onChange={setVaultId} />}
            </div>

            {locked && (
              <div className="mt-2.5 flex">
                <MasterField value={pw} onChange={setPw} submit={false} autoFocus onEnter={() => void act('save')} placeholder={t('inlineMasterPwToSave')} />
              </div>
            )}
            {err && <p className="mt-2 px-2 text-[12px] text-danger">{err}</p>}

            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void act('dismiss')}
                disabled={busy}
                className="inline-flex h-10 shrink-0 items-center bg-line/[0.07] px-4 text-[13px] font-medium text-fg transition-colors hover:bg-line/[0.12]"
              >
                {t('inlineNotNow')}
              </button>
              <button type="button" onClick={() => void act('save')} disabled={busy || (locked && !pw)} className={`${btnPrimary} h-10 flex-1 ${done ? 'disabled:!opacity-100' : ''}`}>
                {done ? <IconCheck size={16} /> : busy ? <Spinner /> : updating ? t('update') : t('save')}
              </button>
            </div>
          </>
      </div>
    </Shell>
  );
}

const el = document.getElementById('root');
if (el) {
  // Seçili dil yüklendikten sonra çiz
  void initI18n().then(() => {
  applyDocumentLocale();
  document.title = t('extName');
  createRoot(el).render(
    <StrictMode>
      {MODE === 'save' ? (
        <SaveCard />
      ) : MODE === 'passkey' ? (
        <PasskeyCard />
      ) : MODE === 'otp' ? (
        <OtpCard />
      ) : MODE === 'generate' ? (
        <GenerateCard />
      ) : MODE === 'menu' ? (
        <MenuCard field={RAW_FIELD === 'new' || RAW_FIELD === 'otp' ? RAW_FIELD : 'login'} />
      ) : (
        <FillCard />
      )}
    </StrictMode>,
  );
  });
}
