/**
 * Tarayıcının confirm() kutusu yerine uygulama içi onay penceresi.
 *
 *   const confirm = useConfirm();
 *   if (!(await confirm({ title: 'Silinsin mi?', message: '…', confirmLabel: 'Sil', danger: true }))) return;
 */

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../shared/i18n';
import { IconTrash } from './icons';

export interface ConfirmOptions {
  readonly title: string;
  readonly message?: ReactNode;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  /** Kırmızı, geri alınamaz işlem görünümü */
  readonly danger?: boolean;
}

type Ask = (o: ConfirmOptions) => Promise<boolean>;

const Ctx = createContext<Ask | null>(null);

export function useConfirm(): Ask {
  const ask = useContext(Ctx);
  if (!ask) throw new Error('useConfirm, ConfirmProvider içinde kullanılmalı.');
  return ask;
}

export function ConfirmProvider({ children }: { children: ReactNode }): JSX.Element {
  const [req, setReq] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);

  const ask = useCallback<Ask>((o) => new Promise((resolve) => setReq({ ...o, resolve })), []);
  const done = useCallback(
    (v: boolean) => {
      req?.resolve(v);
      setReq(null);
    },
    [req],
  );

  return (
    <Ctx.Provider value={ask}>
      {children}
      {req && <Dialog opts={req} onDone={done} />}
    </Ctx.Provider>
  );
}

function Dialog({ opts, onDone }: { opts: ConfirmOptions; onDone: (v: boolean) => void }): JSX.Element {
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    // Tehlikeli işlemde varsayılan odak "Vazgeç"te (yanlışlıkla Enter'a basılırsa silinmesin)
    (opts.danger ? cancelRef : okRef).current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onDone(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [opts.danger, onDone]);

  return (
    <div
      className="fixed inset-0 z-[50] grid place-items-center bg-black/30 p-6 op-scrim-in"
      onMouseDown={(e) => e.target === e.currentTarget && onDone(false)}
      role="presentation"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="op-confirm-title"
        className="op-dialog-in w-full max-w-[340px] rounded-3xl border hairline bg-elevated p-6 shadow-pop"
      >
        {opts.danger && (
          <div className="mb-3 grid h-10 w-10 place-items-center rounded-full bg-danger/10 text-danger">
            <IconTrash size={18} />
          </div>
        )}
        <h2 id="op-confirm-title" className="font-display text-[19px] leading-tight">
          {opts.title}
        </h2>
        {opts.message && <div className="mt-1.5 text-[13px] leading-relaxed text-muted">{opts.message}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => onDone(false)}
            className="rounded-full px-4 py-2 text-[13px] font-medium text-fg bg-surface transition hover:bg-surface2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
          >
            {opts.cancelLabel ?? t('cancel')}
          </button>
          <button
            ref={okRef}
            type="button"
            onClick={() => onDone(true)}
            className={`rounded-full px-4 py-2 text-[13px] font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[rgb(var(--elevated))] ${
              opts.danger ? 'bg-danger text-white hover:brightness-110 focus-visible:ring-danger/50' : 'btn-primary focus-visible:ring-accent/50'
            }`}
          >
            {opts.confirmLabel ?? t('ok')}
          </button>
        </div>
      </div>
    </div>
  );
}
