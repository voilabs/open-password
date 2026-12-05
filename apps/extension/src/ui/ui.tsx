import { useEffect, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../shared/i18n';
import { IconCheck, IconChevronDown, IconEye, IconEyeOff } from './icons';

/**
 * Katman sırası (tek yerde): modal 40 < onay penceresi 50 < açılır menüler 60.
 * Açılır menüler body'ye portal ile çizilir; overflow-hidden paneller onları kesemez.
 */
export const Z = { modal: 40, confirm: 50, popover: 60 } as const;

/**
 * Kısa süreli hata mesajı: 5 sn sonra kendiliğinden temizlenir; yeni mesaj süreyi baştan başlatır.
 */
export function useTransientError(ms = 5000): [string, (msg: string) => void] {
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!err) return;
    const t = setTimeout(() => setErr(''), ms);
    return () => clearTimeout(t);
  }, [err, ms]);
  return [err, setErr];
}


type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'btn-primary hover:brightness-110 disabled:opacity-50',
  secondary: 'metal text-fg hover:brightness-[1.03] disabled:opacity-40',
  ghost: 'text-muted hover:bg-line/[0.07] hover:text-fg disabled:opacity-30',
  danger: 'bg-danger/10 text-danger hover:bg-danger/20',
};

export function Button({
  variant = 'primary',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }): JSX.Element {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-[13px] font-semibold transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-200 ease-spring active:scale-[.97] disabled:cursor-not-allowed ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

export function IconButton({
  label,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }): JSX.Element {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      className={`grid h-8 w-8 place-items-center rounded-xl text-muted transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-200 ease-spring hover:bg-line/[0.08] hover:text-fg active:scale-90 disabled:opacity-30 ${className}`}
      {...props}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }): JSX.Element {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between text-[12px] font-medium text-muted">
        {label}
        {hint && <span className="opacity-70">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export const inputClass =
  'w-full rounded-xl border hairline bg-line/[0.035] px-3 py-2 text-[13px] text-fg placeholder:text-muted/70 outline-none transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-200 ease-spring hover:border-line/20 focus:border-accent/60 focus:bg-elevated focus:shadow-soft focus:ring-4 focus:ring-accent/15';

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>): JSX.Element {
  return <input className={`${inputClass} ${className}`} {...props} />;
}

export function TextArea({ className = '', ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>): JSX.Element {
  return <textarea className={`${inputClass} resize-none ${className}`} {...props} />;
}

export function PasswordInput({
  trailing,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { trailing?: ReactNode }): JSX.Element {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        {...props}
        type={show ? 'text' : 'password'}
        spellCheck={false}
        autoComplete="off"
        className={`${inputClass} pr-[4.5rem] font-mono tracking-wide`}
      />
      <div className="absolute inset-y-0 right-1 flex items-center">
        {trailing}
        <IconButton label={show ? t('hide') : t('show')} tabIndex={-1} onClick={() => setShow((s) => !s)}>
          {show ? <IconEyeOff size={15} /> : <IconEye size={15} />}
        </IconButton>
      </div>
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }): JSX.Element | null {
  if (!children) return null;
  return (
    <p role="alert" className="animate-in flex items-start gap-2 rounded-xl border border-danger/20 bg-danger/10 px-3 py-2 text-xs text-danger">
      <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full bg-danger" />
      <span>{children}</span>
    </p>
  );
}

/** Panoya kopyalar; kısa süre onay işareti gösterir. */
export function CopyButton({ value, label, children }: { value: string; label: string; children: ReactNode }): JSX.Element {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={label}
      disabled={!value}
      className={done ? '!text-ok' : ''}
      onClick={(e) => {
        e.stopPropagation();
        void navigator.clipboard.writeText(value).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1200);
        });
      }}
    >
      {done ? <IconCheck size={15} className="animate-in" /> : children}
    </IconButton>
  );
}

export function Spinner({ size = 14 }: { size?: number }): JSX.Element {
  return (
    <span
      className="inline-block animate-spin rounded-full border-2 border-current border-r-transparent"
      style={{ width: size, height: size }}
    />
  );
}

export interface SelectOption<T extends string | number = string> {
  readonly value: T;
  readonly label: string;
  readonly group?: string;
}

/** Özel açılır seçim menüsü (tarayıcı varsayılan <select> yerine). */
export function Select<T extends string | number>({
  value,
  options,
  onChange,
  disabled,
  ariaLabel,
  align = 'right',
  fullWidth = false,
  renderTrigger,
  className = '',
}: {
  value: T;
  options: ReadonlyArray<SelectOption<T>>;
  onChange: (value: T) => void;
  disabled?: boolean;
  ariaLabel?: string;
  align?: 'left' | 'right';
  fullWidth?: boolean;
  renderTrigger?: (selected: SelectOption<T> | undefined, open: boolean) => ReactNode;
  className?: string;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [shown, setShown] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number; up: boolean } | null>(null);
  const selected = options.find((o) => o.value === value);

  // Menü konumu tetikleyiciye göre (fixed); altta yer yoksa yukarı açılır
  const place = (): void => {
    const r = rootRef.current?.getBoundingClientRect();
    if (!r) return;
    const menuH = Math.min(menuRef.current?.offsetHeight ?? 256, 256);
    const up = r.bottom + 6 + menuH > window.innerHeight && r.top - 6 - menuH > 0;
    const width = fullWidth ? r.width : Math.max(190, r.width);
    const left = align === 'left' ? r.left : r.right - width;
    setPos({
      top: up ? r.top - 6 - menuH : r.bottom + 6,
      left: Math.min(Math.max(left, 4), window.innerWidth - width - 4),
      width,
      up,
    });
  };

  const setMenuOpen = (next: boolean): void => {
    clearTimeout(closeTimer.current);
    setOpen(next);
    if (next) {
      place();
      setMounted(true);
      requestAnimationFrame(() => {
        place(); // gerçek menü yüksekliğiyle yeniden
        requestAnimationFrame(() => setShown(true));
      });
    } else {
      setShown(false);
      closeTimer.current = setTimeout(() => setMounted(false), 150);
    }
  };

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent): void => {
      const t = e.target as Node;
      if (!rootRef.current?.contains(t) && !menuRef.current?.contains(t)) setMenuOpen(false);
    };
    const onMove = (e: Event): void => {
      // Menünün kendi içinde kaydırma konumu bozmasın
      if (e.target instanceof Node && menuRef.current?.contains(e.target)) return;
      place();
    };
    window.addEventListener('scroll', onMove, true);
    window.addEventListener('resize', onMove);
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onMove, true);
      window.removeEventListener('resize', onMove);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const groups: Array<{ label?: string; items: SelectOption<T>[] }> = [];
  for (const o of options) {
    const last = groups[groups.length - 1];
    if (last && last.label === o.group) last.items.push(o);
    else groups.push({ ...(o.group !== undefined ? { label: o.group } : {}), items: [o] });
  }

  return (
    <div ref={rootRef} className={`relative ${fullWidth ? 'block w-full' : 'inline-block'} ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setMenuOpen(!open)}
        className={
          renderTrigger
            ? 'flex w-full items-center text-left outline-none disabled:opacity-40'
            : `flex ${fullWidth ? 'w-full' : 'min-w-[160px]'} items-center justify-between gap-2 rounded-xl border hairline bg-surface px-3.5 py-2 text-[13px] text-fg outline-none transition hover:border-line/20 focus:border-accent disabled:opacity-40`
        }
      >
        {renderTrigger ? (
          renderTrigger(selected, open)
        ) : (
          <>
            <span className="truncate">{selected?.label ?? '—'}</span>
            <IconChevronDown size={14} className={`shrink-0 text-muted transition-transform duration-150 ${open ? 'rotate-180' : ''}`} />
          </>
        )}
      </button>

      {mounted && pos && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.width, zIndex: Z.popover }}
          className={`scrollbar-thin max-h-64 ${pos.up ? 'origin-bottom' : 'origin-top'} overflow-y-auto space-y-0.5 rounded-[22px] border hairline bg-elevated p-[5px] text-[13px] shadow-card transition-[transform,opacity] duration-150 ease-out ${
            shown ? 'translate-y-0 scale-100 opacity-100' : `${pos.up ? 'translate-y-1' : '-translate-y-1'} scale-[0.98] opacity-0 pointer-events-none`
          }`}
        >
          {groups.map((g, gi) => (
            <div key={gi} className={gi > 0 ? 'mt-1 border-t hairline pt-1' : ''}>
              {g.label && <div className="px-2.5 py-1 text-[12px] font-medium text-muted">{g.label}</div>}
              {g.items.map((o) => {
                const active = o.value === value;
                return (
                  <button
                    key={String(o.value)}
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      setMenuOpen(false);
                      onChange(o.value);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-left transition ${
                      active ? 'bg-line/[0.08] font-medium text-fg' : 'hover:bg-line/[0.06]'
                    }`}
                  >
                    <span className="truncate">{o.label}</span>
                    {active && <IconCheck size={13} className="shrink-0" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}

/** Açma/kapama anahtarı (tüm ekranlarda aynı). */
export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
}): JSX.Element {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors duration-300 ease-spring disabled:opacity-40 ${
        checked ? 'btn-primary' : 'bg-line/20'
      }`}
    >
      <span
        className={`absolute top-[3px] h-[14px] w-[14px] rounded-full bg-white shadow-sm transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-300 ease-spring ${
          checked ? 'left-[19px]' : 'left-[3px]'
        }`}
      />
    </button>
  );
}

/** Başlık + açıklama + sağ eylemler: tüm sağ panellerde aynı başlık dili. */
export function PaneHeader({
  title,
  subtitle,
  icon,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
}): JSX.Element {
  return (
    <div className="flex items-center gap-3 border-b hairline px-5 py-4">
      {icon && <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl metal text-fg">{icon}</div>}
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-[17px] font-semibold tracking-tight">{title}</h2>
        {subtitle && <p className="truncate text-[12px] text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  );
}

/**
 * Alt çizgisi aktif sekmeye kayarak giden sekme çubuğu.
 * Üzerine gelinen sekmede ortadan açılan ince bir önizleme çizgisi belirir.
 */
export function Tabs<T extends string>({
  value,
  tabs,
  onChange,
  className = '',
  stretch = false,
}: {
  value: T | null;
  tabs: ReadonlyArray<{ id: T; label: ReactNode }>;
  onChange: (id: T) => void;
  className?: string;
  stretch?: boolean;
}): JSX.Element {
  const refs = useRef(new Map<T, HTMLButtonElement>());
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const measure = (): void => {
      const el = value !== null ? refs.current.get(value) : undefined;
      setBar(el ? { left: el.offsetLeft + 8, width: el.offsetWidth - 16 } : null);
    };
    measure();
    // İlk ölçümde kaydırma animasyonu olmasın
    const id = requestAnimationFrame(() => setReady(true));
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', measure);
    };
  }, [value, tabs]);

  const onKey = (e: React.KeyboardEvent): void => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const i = tabs.findIndex((t) => t.id === value);
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
    if (next) {
      onChange(next.id);
      refs.current.get(next.id)?.focus();
    }
  };

  return (
    <div role="tablist" onKeyDown={onKey} className={`relative flex ${className}`}>
      {tabs.map((t) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => {
              if (el) refs.current.set(t.id, el);
              else refs.current.delete(t.id);
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active || value === null ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={`group relative flex items-center justify-center gap-2 px-3 py-2.5 text-[13px] font-medium transition-colors duration-200 ${
              stretch ? 'flex-1' : ''
            } ${active ? 'text-fg' : 'text-muted hover:text-fg'}`}
          >
            {t.label}
            {!active && (
              <span className="pointer-events-none absolute inset-x-2 bottom-0 h-[2px] origin-center scale-x-0 rounded-full bg-line/25 transition-transform duration-300 ease-spring group-hover:scale-x-100" />
            )}
          </button>
        );
      })}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-0 left-0 h-[2px] w-[100px] origin-left rounded-full bg-accent ${
          ready ? 'transition-[transform,opacity] duration-300 ease-spring' : ''
        }`}
        style={{
          transform: `translateX(${bar?.left ?? 0}px) scaleX(${(bar?.width ?? 0) / 100})`,
          opacity: bar ? 1 : 0,
        }}
      />
    </div>
  );
}

/**
 * Arka planı koruyan modal: arkadaki ekran yerinde kalır, üstü karartılır.
 * Esc veya dışarı tıklama kapatır; açılış/kapanış animasyonludur, odak modalda tutulur.
 */
export function Modal({
  open,
  onClose,
  label,
  children,
  width = 520,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
  width?: number;
}): JSX.Element | null {
  const [mounted, setMounted] = useState(open);
  const boxRef = useRef<HTMLDivElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      restoreRef.current = document.activeElement as HTMLElement | null;
      setMounted(true);
      return;
    }
    // Kapanış animasyonu (0.18 sn) bitince kaldır
    const t = setTimeout(() => {
      setMounted(false);
      restoreRef.current?.focus?.({ preventScroll: true });
    }, 200);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open || !mounted) return;
    const box = boxRef.current;
    box?.querySelector<HTMLElement>('input, select, textarea, button')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'Tab' && box) {
        // Odak modalın dışına çıkmasın
        const items = [...box.querySelectorAll<HTMLElement>('button, input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
          (el) => !el.hasAttribute('disabled'),
        );
        const first = items[0];
        const last = items[items.length - 1];
        if (!first || !last) return;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, mounted, onClose]);

  if (!mounted) return null;
  // body'ye taşınır: transform/overflow içeren üst öğeler (sekme animasyonu, kartlar) fixed konumu bozmasın
  return createPortal(
    <div
      role="presentation"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      style={{ zIndex: Z.modal }}
      // backdrop-filter yok: Chrome eklenti popup'larında arkayı düz siyaha boyayabiliyor
      className={`fixed inset-0 grid place-items-center bg-black/30 p-6 ${open ? 'op-scrim-in' : 'op-scrim-out'}`}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        style={{ maxWidth: width }}
        className={`panel scrollbar-thin max-h-full w-full overflow-y-auto !rounded-[28px] shadow-pop ${open ? 'op-dialog-in' : 'op-dialog-out'}`}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Şifre gücü: anahtar dişi gibi kertikli 4 parça. Ürünün imza detayı; yalnızca şifre gücünde kullanılır.
 */
export function KeyStrength({ level, label, meta }: { level: 0 | 1 | 2 | 3 | 4; label: string; meta?: ReactNode }): JSX.Element {
  const tone = level >= 3 ? 'bg-ok/80' : level === 2 ? 'bg-amber-500/80' : 'bg-danger/80';
  return (
    <div className="flex items-center gap-2" role="meter" aria-valuemin={0} aria-valuemax={4} aria-valuenow={level} aria-label={t('passwordStrengthAria', label)}>
      <div className="flex flex-1 gap-1">
        {[1, 2, 3, 4].map((n) => (
          <span
            key={n}
            className={`h-1 flex-1 rounded-full transition-colors duration-200 ${n <= level ? tone : 'bg-line/10'}`}
          />
        ))}
      </div>
      <span className="text-[12px] tabular-nums text-muted">
        {label}
        {meta}
      </span>
    </div>
  );
}
