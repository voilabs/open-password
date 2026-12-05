import { useEffect, useRef, useState, type FormEvent } from 'react';
import { t } from '../../shared/i18n';
import { send, type StateInfo } from '../../shared/messages';
import { useConfirm } from '../../ui/confirm';
import { vaultDot } from '../../ui/brand';
export { vaultDot };
import { IconCheck, IconChevronDown, IconPlus, IconX } from '../../ui/icons';

/**
 * Bu cihaza bağlı kasalar arasında geçiş, yeni kasa ekleme ve kaldırma.
 * Geçiş mevcut kasayı kilitler; seçilen kasa kendi ana şifresiyle açılır.
 */
export function VaultSwitcher({
  state,
  onChanged,
  align = 'left',
}: {
  state: StateInfo;
  onChanged: () => void;
  align?: 'left' | 'right';
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const confirm = useConfirm();
  const active = state.vaults.find((v) => v.id === state.activeVault) ?? state.vaults[0];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    try {
      await fn();
      setOpen(false);
      setAdding(false);
      setName('');
      onChanged();
    } finally {
      setBusy(false);
    }
  };

  const add = (e: FormEvent): void => {
    e.preventDefault();
    void run(() => send('vaults:add', { name }));
  };

  const remove = async (id: string, vaultName: string): Promise<void> => {
    setOpen(false);
    const ok = await confirm({
      title: t('vaultsRemove'),
      message: t('vaultsRemoveConfirm', vaultName),
      confirmLabel: t('vaultsRemove'),
      danger: true,
    });
    if (ok) await run(() => send('vaults:remove', { id }));
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title={t('vaultsTitle')}
        className="flex h-9 max-w-[180px] items-center gap-2 bg-line/[0.06] pl-3 pr-2.5 text-[13px] font-medium transition-colors hover:bg-line/[0.1]"
      >
        <span className={`h-2 w-2 shrink-0 rounded-full ${vaultDot(state.vaults.findIndex((v) => v.id === state.activeVault))}`} aria-hidden />
        <span className="truncate">{active?.name}</span>
        <IconChevronDown size={14} className={`shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          className={`animate-in glass absolute top-11 z-[70] w-64 overflow-hidden rounded-[22px] border hairline p-1.5 text-[13px] shadow-pop ${
            align === 'right' ? 'right-0 origin-top-right' : 'left-0 origin-top-left'
          }`}
        >
          <div className="px-3 pb-1 pt-1.5 text-[11px] font-medium text-muted">{t('vaultsTitle')}</div>
          {state.vaults.map((v) => {
            const isActive = v.id === state.activeVault;
            return (
              <div key={v.id} className="group relative">
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => (isActive ? setOpen(false) : void run(() => send('vaults:switch', { id: v.id })))}
                  className="flex h-11 w-full items-center gap-2.5 pl-3 pr-9 text-left transition-colors hover:bg-line/[0.07] focus-visible:bg-line/[0.07]"
                >
                  <span className="grid w-4 shrink-0 place-items-center text-accent">{isActive && <IconCheck size={14} />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium leading-tight">{v.name}</span>
                    <span className="block truncate font-mono text-[11px] text-muted">
                      {v.initialized ? (v.label ?? '') : t('vaultsNotSetUp')}
                    </span>
                  </span>
                </button>
                {v.id !== 'default' && (
                  <button
                    type="button"
                    aria-label={t('vaultsRemove')}
                    title={t('vaultsRemove')}
                    onClick={() => void remove(v.id, v.name)}
                    className="absolute right-1.5 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center text-muted opacity-0 transition hover:bg-danger/10 hover:text-danger focus-visible:opacity-100 group-hover:opacity-100"
                  >
                    <IconX size={13} />
                  </button>
                )}
              </div>
            );
          })}
          <div className="my-1 h-px bg-line/[0.08]" />
          {adding ? (
            <form onSubmit={add} className="space-y-1.5 p-1.5">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('vaultsNamePlaceholder')}
                maxLength={40}
                autoFocus
                spellCheck={false}
                className="h-9 w-full bg-line/[0.06] px-3.5 text-[13px] outline-none focus:ring-2 focus:ring-accent/30"
              />
              <p className="px-1 text-[11px] leading-snug text-muted">{t('vaultsAddHint')}</p>
              <button type="submit" disabled={busy} className="btn-primary h-8 w-full text-[13px] font-medium">
                {t('vaultsAdd')}
              </button>
            </form>
          ) : (
            <button
              type="button"
              role="menuitem"
              onClick={() => setAdding(true)}
              className="flex h-9 w-full items-center gap-2.5 px-3 text-left transition-colors hover:bg-line/[0.07] focus-visible:bg-line/[0.07]"
            >
              <span className="grid w-4 place-items-center text-muted">
                <IconPlus size={14} />
              </span>
              {t('vaultsAdd')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
