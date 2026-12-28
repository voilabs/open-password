/**
 * The menu behind the icon in a field (?mode=menu&field=login|new|otp): this site's accounts,
 * unlocking the vault, a new entry and a generated password. It also opens by itself, with a
 * warning, on a site that only looks like one in the vault.
 */

import { useEffect, useState, type FormEvent } from 'react';
import { DEFAULT_PASSWORD_OPTIONS, generatePassword } from '@core/generator';
import { t } from '../shared/i18n';
import { send, type InlineItem, type InlineState, type MenuField } from '../shared/messages';
import { Avatar, vaultDot } from '../ui/brand';
import { IconCheck, IconEye, IconEyeOff, IconPlus, IconRefresh, IconSparkles } from '../ui/icons';
import { Spinner, useTransientError } from '../ui/ui';
import { CardHeader, LookalikeWarning, MasterField, SABER_MS, Saber, ScrollList, Shell, btnOutline, btnPrimary, cardBox, close, groupBox, rowPill, useEscape } from './common';
import { GenerateCard } from './GenerateCard';

const newPassword = (): string => generatePassword({ ...DEFAULT_PASSWORD_OPTIONS, length: 20 });
const row = `${rowPill} flex w-full items-center gap-3 py-1.5 pl-1.5 pr-4 text-left transition-colors hover:bg-line/[0.12] disabled:opacity-60`;
const smallBtn = 'grid h-8 w-8 shrink-0 place-items-center text-muted transition-colors hover:bg-line/[0.08] hover:text-fg';

/** Up and down move between the rows, as in any menu. */
function moveFocus(e: React.KeyboardEvent<HTMLDivElement>): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-row]:not(:disabled)')];
  if (!rows.length) return;
  e.preventDefault();
  const at = rows.indexOf(document.activeElement as HTMLButtonElement);
  const step = e.key === 'ArrowDown' ? 1 : -1;
  rows[at < 0 ? (step > 0 ? 0 : rows.length - 1) : (at + step + rows.length) % rows.length]!.focus();
}

export function MenuCard({ field }: { field: MenuField }): JSX.Element {
  const [state, setState] = useState<InlineState | null>(null);
  const [view, setView] = useState<'list' | 'create' | 'generate'>('list');
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pw, setPw] = useState('');
  const [user, setUser] = useState('');
  const [password, setPassword] = useState('');
  const [shown, setShown] = useState(false);
  const [err, setErr] = useTransientError();
  useEscape(() => (view === 'create' ? setView('list') : close()));

  useEffect(() => {
    send('inline:state', {}).then(setState, () => close());
  }, []);

  if (view === 'generate') return <GenerateCard />;
  if (!state) return <Shell>{null}</Shell>;
  const site = state.host.replace(/^www\./, '');
  const items = field === 'otp' ? state.items.filter((i) => i.hasTotp) : state.items;
  // Saving under a name that is already there changes that account instead of adding a second one
  const existing = user.trim() ? state.items.find((i) => i.username.toLowerCase() === user.trim().toLowerCase()) : undefined;

  const run = async (id: string, action: () => Promise<void>): Promise<void> => {
    setBusy(id);
    setErr('');
    try {
      await action();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const finish = (id: string): void => {
    setDone(id);
    setTimeout(() => close(false, true), SABER_MS);
  };

  const unlock = (e: FormEvent): void => {
    e.preventDefault();
    void run('unlock', async () => {
      try {
        setState(await send('inline:unlock', { masterPassword: pw }));
      } finally {
        setPw('');
      }
    });
  };
  const fill = (item: InlineItem): Promise<void> =>
    run(item.id, async () => {
      if (field === 'otp') {
        if (!(await send('inline:otp-fill', { entryId: item.id })).filled) throw new Error(t('otpNoCodeField'));
      } else {
        const r = await send('inline:fill', { entryId: item.id });
        if (!r.filled) throw new Error(t('inlineNoFields'));
        if (r.totp) await navigator.clipboard.writeText(r.totp).catch(() => undefined);
      }
      finish(item.id);
    });
  const create = (e: FormEvent): void => {
    e.preventDefault();
    void run('create', async () => {
      const r = await send('inline:create', { username: user, password, ...(existing ? { entryId: existing.id } : {}) });
      if (!r.filled) throw new Error(t('inlineNoFields'));
      finish('create');
    });
  };
  const openCreate = (generated: string): void => {
    setPassword(generated);
    setShown(!!generated);
    setView('create');
  };

  let body: JSX.Element;
  if (state.status !== 'unlocked') {
    body = (
      <form onSubmit={unlock} className="flex">
        <MasterField value={pw} onChange={setPw} busy={busy === 'unlock'} placeholder={t('inlineUnlockPlaceholder', site)} />
      </form>
    );
  } else if (view === 'create') {
    const input = 'op-shape h-6 min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none';
    body = (
      <form onSubmit={create}>
        <div className={groupBox}>
          <label className={`${rowPill} flex items-center px-5 py-2.5`}>
            <span className="w-[76px] shrink-0 text-[12px] text-muted">{t('detailUsername')}</span>
            <input name="username" value={user} onChange={(e) => setUser(e.target.value)} maxLength={512} autoFocus spellCheck={false} autoComplete="off" className={input} />
          </label>
          <div className={`${rowPill} flex items-center py-1.5 pl-5 pr-1.5`}>
            <label className="flex min-w-0 flex-1 items-center">
              <span className="w-[76px] shrink-0 text-[12px] text-muted">{t('inlinePasswordLabel')}</span>
              <input
                name="password"
                type={shown ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                maxLength={1024}
                spellCheck={false}
                autoComplete="off"
                className={`${input} ${shown ? 'font-mono' : ''}`}
              />
            </label>
            <button type="button" className={smallBtn} aria-label={t(shown ? 'hide' : 'show')} onClick={() => setShown(!shown)}>
              {shown ? <IconEyeOff size={15} /> : <IconEye size={15} />}
            </button>
            <button
              type="button"
              className={smallBtn}
              aria-label={t('editorGeneratePassword')}
              title={t('editorGeneratePassword')}
              onClick={() => {
                setPassword(newPassword());
                setShown(true);
              }}
            >
              <IconRefresh size={15} />
            </button>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <button type="button" className={btnOutline} disabled={!!busy || !!done} onClick={() => setView('list')}>
            {t('cancel')}
          </button>
          <button type="submit" disabled={!password || !!busy || !!done} className={`${btnPrimary} h-10 flex-1 ${done ? 'disabled:!opacity-100' : ''}`}>
            {done ? <IconCheck size={16} /> : busy ? <Spinner /> : existing ? t('update') : t('save')}
          </button>
        </div>
      </form>
    );
  } else {
    body = (
      <div className={groupBox}>
        <ScrollList max={230}>
          {items.map((it) => (
            <button key={it.id} type="button" data-row disabled={!!busy || !!done} onClick={() => void fill(it)} className={row}>
              <Avatar name={it.username || it.title} size={30} circle />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-fg">{it.username || t('inlineNoUsername')}</span>
                <span className="flex items-center gap-1.5 text-[11px] text-muted">
                  <span className="truncate">{it.title}</span>
                  {it.vault && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${vaultDot(it.vault.index)}`} title={it.vault.name} />}
                </span>
              </span>
              {done === it.id ? <IconCheck size={15} className="shrink-0 text-accent" /> : busy === it.id ? <Spinner /> : null}
            </button>
          ))}
        </ScrollList>
        {items.length === 0 && <p className="px-5 py-2 text-[13px] text-muted">{t('vaultNoMatches')}</p>}
        {field !== 'otp' && !state.lookalike && (
          <>
            <button type="button" data-row disabled={!!busy || !!done} onClick={() => openCreate('')} className={row}>
              <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-line/[0.07] text-fg"><IconPlus size={15} /></span>
              <span className="text-[13px] font-medium text-fg">{t('vaultNewEntry')}</span>
            </button>
            <button type="button" data-row disabled={!!busy || !!done} onClick={() => (field === 'new' ? setView('generate') : openCreate(newPassword()))} className={row}>
              <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-line/[0.07] text-fg"><IconSparkles size={15} /></span>
              <span className="text-[13px] font-medium text-fg">{t('editorGeneratePassword')}</span>
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <Shell>
      <div className={cardBox} onKeyDown={moveFocus}>
        {done && <Saber />}
        <span className="sr-only" role="status">{done ? t('inlineFilled') : ''}</span>
        <CardHeader title={view === 'create' ? t('vaultNewEntry') : site} {...(view === 'create' ? { sub: site } : {})} onClose={() => close()} />
        {state.lookalike && <LookalikeWarning domain={state.lookalike} />}
        {body}
        {err && <p role="alert" className="mt-2 px-2 text-[12px] text-danger">{err}</p>}
      </div>
    </Shell>
  );
}
