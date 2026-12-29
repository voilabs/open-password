/**
 * Where the list looks: every open vault, one vault, or the trash. A menu in the popup, the sidebar
 * in the large window.
 */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t } from '../../shared/i18n';
import { send, type VaultSummary } from '../../shared/messages';
import { vaultDot } from '../../ui/brand';
import { IconChevronDown, IconInbox, IconLock, IconPlus, IconTrash, IconVault } from '../../ui/icons';
import { ErrorText } from '../../ui/ui';

/** 'all', 'trash' or a vault id */
export type Place = string;

interface NavProps {
  readonly vaults: readonly VaultSummary[];
  readonly place: Place;
  readonly total: number;
  readonly trashed: number;
  readonly onPlace: (place: Place) => void;
  /** The active vault changed (a locked one was picked or a new one added): the screen starts over. */
  readonly onSwitched: () => void;
}

function Row({ icon, name, sub, dot, selected, onClick }: { icon: JSX.Element; name: string; sub: string; dot?: string | undefined; selected: boolean; onClick: () => void }): JSX.Element {
  return (
    <button
      type="button"
      aria-current={selected ? 'page' : undefined}
      onClick={onClick}
      className={`flex w-full items-center gap-3 !rounded-2xl px-2.5 py-2 text-left transition-colors ${selected ? 'bg-accentMuted/60' : 'hover:bg-line/[0.06]'}`}
    >
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${selected ? 'bg-accent text-accentInk' : 'bg-line/[0.07] text-muted'}`}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[14px] font-medium leading-tight">{name}</span>
          {dot && <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden />}
        </span>
        <span className="block truncate text-[12px] text-muted">{sub}</span>
      </span>
    </button>
  );
}

export function VaultNav({ vaults, place, total, trashed, onPlace, onSwitched }: NavProps): JSX.Element {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const run = async (request: Promise<unknown>): Promise<void> => {
    setBusy(true);
    setErr('');
    try {
      await request;
      onSwitched();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  const add = (e: FormEvent): void => {
    e.preventDefault();
    if (name.trim()) void run(send('vaults:add', { name: name.trim() }));
  };

  return (
    <nav aria-label={t('vaultsTitle')} className="space-y-0.5">
      <Row icon={<IconInbox size={17} />} name={t('filterAll')} sub={t('vaultsCount', total)} selected={place === 'all'} onClick={() => onPlace('all')} />
      {vaults.map((v, i) => (
        <Row
          key={v.id}
          icon={v.open ? <IconVault size={17} /> : <IconLock size={16} />}
          name={v.name}
          sub={!v.initialized ? t('vaultsNotSetUp') : v.open ? t('vaultsCount', v.count ?? 0) : t('vaultsLocked')}
          dot={vaults.length > 1 ? vaultDot(i) : undefined}
          selected={place === v.id}
          // A locked vault opens with its own master password
          onClick={() => (v.open ? onPlace(v.id) : !busy && void run(send('vaults:switch', { id: v.id })))}
        />
      ))}
      <Row icon={<IconTrash size={16} />} name={t('filterTrash')} sub={t('vaultsCount', trashed)} selected={place === 'trash'} onClick={() => onPlace('trash')} />
      <div className="pt-1.5">
        {adding ? (
          <form onSubmit={add} className="space-y-1.5">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Escape') return;
                e.stopPropagation();
                setAdding(false);
              }}
              placeholder={t('vaultsNamePlaceholder')}
              aria-label={t('vaultsNamePlaceholder')}
              maxLength={40}
              autoFocus
              spellCheck={false}
              className="h-9 w-full bg-line/[0.06] px-3.5 text-[13px] outline-none focus:ring-2 focus:ring-accent/30"
            />
            <p className="px-2 text-[11px] leading-snug text-muted">{t('vaultsAddHint')}</p>
            <button type="submit" disabled={busy || !name.trim()} className="btn-primary h-9 w-full text-[13px] font-medium">
              {t('vaultsAdd')}
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex h-9 w-full items-center justify-center gap-2 bg-line/[0.06] text-[13px] font-medium transition-colors hover:bg-line/[0.1]"
          >
            <IconPlus size={14} /> {t('vaultsAdd')}
          </button>
        )}
        {err && <ErrorText>{err}</ErrorText>}
      </div>
    </nav>
  );
}

/** The popup's button for the same places. */
export function VaultMenu(props: NavProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { place, vaults } = props;

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const label = place === 'all' ? t('filterAll') : place === 'trash' ? t('filterTrash') : vaults.find((v) => v.id === place)?.name;
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        title={t('vaultsTitle')}
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 max-w-[180px] items-center gap-2 bg-line/[0.06] pl-1.5 pr-3 text-[13px] font-medium transition-colors hover:bg-line/[0.1]"
      >
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent text-accentInk">
          {place === 'trash' ? <IconTrash size={13} /> : place === 'all' ? <IconInbox size={13} /> : <IconVault size={13} />}
        </span>
        <span className="truncate">{label}</span>
        <IconChevronDown size={14} className={`shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="animate-in glass scrollbar-thin absolute left-0 top-11 z-[70] max-h-[460px] w-[288px] origin-top-left overflow-y-auto rounded-[24px] border hairline p-2 shadow-pop">
          <VaultNav
            {...props}
            onPlace={(p) => {
              setOpen(false);
              props.onPlace(p);
            }}
          />
        </div>
      )}
    </div>
  );
}
