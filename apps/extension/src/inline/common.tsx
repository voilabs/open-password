/** Sayfa içi kartların ortak parçaları. */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { t } from '../shared/i18n';
import { send, type VaultRef } from '../shared/messages';
import { Logo, vaultDot } from '../ui/brand';
import { IconArrowLeft, IconCheck, IconChevronDown, IconX } from '../ui/icons';
import { Spinner } from '../ui/ui';

/** İçerik yüksekliğini üst sayfaya bildirir (yalnızca sayı; veri yok). */
function useReportHeight(ref: React.RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const post = (): void => window.parent.postMessage({ op: 'op:resize', height: Math.ceil(el.getBoundingClientRect().height) }, '*');
    post();
    const ro = new ResizeObserver(post);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
}

export function close(forSite = false, done = false): void {
  void send('inline:close', { forSite, done }).catch(() => undefined);
}

export function useEscape(onEsc: () => void): void {
  useEffect(() => {
    const k = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onEsc();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onEsc]);
}

export const surface = 'border hairline bg-elevated shadow-[0_4px_12px_-2px_rgb(0_0_0/0.28)] ';

export function CloseButton({ onClick }: { onClick: () => void }): JSX.Element {
  return (
    <button
      type="button"
      aria-label={t('close')}
      title={t('closeWithEsc')}
      onClick={onClick}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-200 ease-spring hover:bg-line/[0.08] hover:text-fg active:scale-90"
    >
      <IconX size={16} />
    </button>
  );
}

export function Shell({ children }: { children: React.ReactNode }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useReportHeight(ref);
  return (
    <div ref={ref} className="flex flex-col items-center gap-2 px-3 pb-4 pt-2.5">
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Kartların ortak dili: tek yükseklik ölçeği (40 alan / 36 düğme), hep hap şekli
// ---------------------------------------------------------------------------

export const btnPrimary =
  'btn-primary inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-5 text-[13px] font-medium transition-transform duration-200 active:scale-95 disabled:opacity-40';
export const btnGhost =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap bg-line/[0.06] px-4 text-[13px] font-medium text-fg transition-colors hover:bg-line/[0.1] disabled:opacity-40';
export const btnText =
  'inline-flex h-9 shrink-0 items-center whitespace-nowrap px-3 text-[12px] text-muted transition-colors hover:bg-line/[0.05] hover:text-fg';

/** Kart başlığı: ikon/avatar · başlık + alt satır · kapat. */
export function CardHead({ icon, title, sub, onClose }: { icon: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; onClose?: () => void }): JSX.Element {
  return (
    <div className="flex items-center gap-3 p-1">
      <div className="shrink-0">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] font-medium leading-tight text-fg">{title}</div>
        {sub && <div className="mt-0.5 truncate text-[12px] text-muted">{sub}</div>}
      </div>
      {onClose && <CloseButton onClick={onClose} />}
    </div>
  );
}

/** Ana şifre alanı: hap içinde, gönder düğmesi alanın içinde sağda (ayrı mor daire yok). */
export function MasterField({
  value,
  onChange,
  placeholder,
  busy = false,
  submit = true,
  autoFocus = true,
  onEnter,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  busy?: boolean;
  /** true: içteki ok düğmesi formu gönderir */
  submit?: boolean;
  autoFocus?: boolean;
  onEnter?: () => void;
}): JSX.Element {
  return (
    <div className="flex h-10 min-w-0 flex-1 items-center rounded-full bg-line/[0.06] pl-4 pr-1 transition-shadow focus-within:ring-2 focus-within:ring-accent/40">
      <input
        type="password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => onEnter && e.key === 'Enter' && value && onEnter()}
        placeholder={placeholder}
        autoFocus={autoFocus}
        autoComplete="off"
        className="op-shape min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-muted"
      />
      {submit && (
        <button
          type="submit"
          disabled={!value || busy}
          aria-label={t('unlock')}
          className="grid h-8 w-8 shrink-0 place-items-center text-muted transition-colors enabled:bg-accent enabled:text-white disabled:opacity-60"
        >
          {busy ? <Spinner /> : <IconArrowLeft size={15} className="rotate-180" />}
        </button>
      )}
    </div>
  );
}

/** Başarı satırı (yeşil onay + metin). */
export function DoneRow({ text, sub }: { text: string; sub?: string }): JSX.Element {
  return (
    <div className="animate-in flex items-center gap-3 p-1">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ok/15 text-ok">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
      </div>
      <div className="min-w-0">
        <div className="text-[14px] font-medium text-fg">{text}</div>
        {sub && <div className="text-[12px] text-muted">{sub}</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Kaydetme kartı düzeni: başlık (logo · başlık · yuvarlak düğmeler) → alan kutusu → alt düğmeler
// ---------------------------------------------------------------------------

/** Kart kabı: tüm kartlarda aynı köşe ve iç boşluk. */
export const cardBox = `animate-in relative w-full rounded-[28px] p-3 ${surface}`;
/** İnce ayraçlı alan kutusu. */
export const groupBox = 'op-group space-y-0.5';
/** Alan kutusundaki tek satır: hap şeklinde, satırlar arasında 2px boşluk. */
export const rowPill = 'op-shape rounded-full bg-line/[0.07]';
export const roundBtn =
  'grid h-8 w-8 shrink-0 place-items-center rounded-full bg-line/[0.07] text-muted transition-colors hover:bg-line/[0.12] hover:text-fg';
export const btnOutline =
  'inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap border border-line/20 px-4 text-[13px] font-medium text-fg transition-colors hover:bg-line/[0.06] disabled:opacity-40';

/** Kart başlığı: marka · başlık (+ alt satır) · ek düğmeler · kapat. */
export function CardHeader({
  title,
  sub,
  actions,
  onClose,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
  onClose?: () => void;
}): JSX.Element {
  return (
    <div className="flex items-center gap-2.5 px-1 pb-3">
      <Logo size={20} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold leading-tight text-fg">{title}</div>
        {sub && <div className="mt-0.5 truncate text-[12px] text-muted">{sub}</div>}
      </div>
      {actions}
      {onClose && (
        <button type="button" aria-label={t('close')} title={t('closeWithEsc')} onClick={onClose} className={roundBtn}>
          <IconX size={15} />
        </button>
      )}
    </div>
  );
}

/** Alan kutusundaki etiketli satır. */
export function FieldRow({ label, children }: { label: string; children: React.ReactNode }): JSX.Element {
  return (
    <div className={`${rowPill} flex items-center px-5 py-2.5`}>
      <span className="w-[76px] shrink-0 text-[12px] text-muted">{label}</span>
      <div className="flex h-6 min-w-0 flex-1 items-center text-[13px] text-fg">{children}</div>
    </div>
  );
}

/** Kaydedilecek kasa seçimi (alan kutusunun son satırı). Liste kartın üstünde yüzer. */
export function VaultPicker({
  vaults,
  value,
  onChange,
}: {
  vaults: readonly VaultRef[];
  value: string;
  onChange: (id: string) => void;
}): JSX.Element | null {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [open]);
  if (vaults.length < 2) return null;
  const idx = Math.max(0, vaults.findIndex((v) => v.id === value));
  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOpen(false)}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`${rowPill} flex w-full items-center px-5 py-2.5 text-left transition-colors hover:bg-line/[0.1]`}
      >
        <span className="flex min-w-0 flex-1 items-center">
          <span className="w-[76px] shrink-0 text-[12px] text-muted">{t('inlineVault')}</span>
          <span className="flex h-6 min-w-0 flex-1 items-center gap-2 text-[13px] text-fg">
            <span className={`h-2 w-2 shrink-0 rounded-full ${vaultDot(idx)}`} aria-hidden />
            <span className="truncate">{vaults[idx]?.name}</span>
          </span>
        </span>
        <IconChevronDown size={14} className={`shrink-0 text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          role="listbox"
          className="animate-in absolute inset-x-1.5 bottom-full z-20 mb-1 space-y-0.5 rounded-[22px] border hairline bg-elevated p-[5px] shadow-pop"
        >
          {vaults.map((v, i) => {
            const sel = v.id === value;
            return (
              <button
                key={v.id}
                type="button"
                role="option"
                aria-selected={sel}
                onClick={() => {
                  onChange(v.id);
                  setOpen(false);
                }}
                className={`flex h-9 w-full items-center gap-2.5 px-3 text-left text-[13px] text-fg transition-colors ${
                  sel ? 'bg-accent/[0.14]' : 'hover:bg-line/[0.06]'
                }`}
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${vaultDot(i)}`} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{v.name}</span>
                {sel && <IconCheck size={14} className="shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
