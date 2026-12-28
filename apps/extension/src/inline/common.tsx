/** Sayfa içi kartların ortak parçaları. */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { t } from '../shared/i18n';
import { send, type SaveCandidate, type VaultRef } from '../shared/messages';
import { Avatar, Logo, vaultDot } from '../ui/brand';
import { IconArrowLeft, IconCheck, IconChevronDown, IconPlus, IconX } from '../ui/icons';
import { Spinner } from '../ui/ui';

/** İçerik yüksekliğini üst sayfaya bildirir (yalnızca sayı; veri yok). */
function useReportHeight(ref: React.RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const height = (): number => Math.ceil(el.getBoundingClientRect().height);
    const post = (): void => window.parent.postMessage({ op: 'op:resize', height: height() }, '*');
    // In a low window the frame is shorter than the card: then the card itself scrolls
    const fit = (): void => {
      document.documentElement.style.overflowY = height() > window.innerHeight + 1 ? 'auto' : 'hidden';
    };
    post();
    const ro = new ResizeObserver(() => {
      post();
      fit();
    });
    ro.observe(el);
    window.addEventListener('resize', fit);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', fit);
    };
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

// Kart: düz kart yüzeyi + ince çizgi; sayfadan ayrılması için yalnızca kısa, yumuşak bir gölge
export const surface = 'border hairline bg-elevated shadow-[0_10px_28px_-14px_rgb(0_0_0/0.35)] ';

export function CloseButton({ onClick }: { onClick: () => void }): JSX.Element {
  return (
    <button
      type="button"
      aria-label={t('close')}
      title={t('closeWithEsc')}
      onClick={onClick}
      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-muted transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-200 ease-spring hover:bg-surface hover:text-fg active:scale-95"
    >
      <IconX size={16} />
    </button>
  );
}

/** The site imitates one in the vault. */
export function LookalikeWarning({ domain }: { domain: string }): JSX.Element {
  return (
    <p role="alert" className="mb-3 rounded-[20px] bg-danger/10 px-4 py-3 text-[13px] leading-snug text-danger">
      {t('inlineLookalikeWarning', domain)}
    </p>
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
  'btn-primary inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-5 text-[13px] font-medium active:scale-[.98] disabled:opacity-40';
export const btnGhost =
  'inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap bg-line/[0.07] px-4 text-[13px] font-medium text-fg transition-colors hover:bg-line/[0.12] disabled:opacity-40';
export const btnText =
  'inline-flex h-9 shrink-0 items-center whitespace-nowrap px-3 text-[12px] text-muted transition-colors hover:bg-line/[0.05] hover:text-fg';

/**
 * A list of accounts that scrolls on its own, so that a long one never pushes the buttons out of the card.
 * It starts at the selected row. At its end the card goes on scrolling, never the page behind (index.html).
 */
export function ScrollList({ max, children }: { max: number; children: React.ReactNode }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = ref.current;
    const row = list?.querySelector('[aria-checked="true"]');
    if (!list || !row) return;
    const over = row.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom;
    if (over > 0) list.scrollTop += over;
  }, []);
  return (
    <div ref={ref} style={{ maxHeight: max }} className="scrollbar-thin space-y-0.5 overflow-y-auto">
      {children}
    </div>
  );
}

/** Kart başlığı: ikon/avatar · başlık + alt satır · kapat. */
export function CardHead({ icon, title, sub, onClose }: { icon: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; onClose?: () => void }): JSX.Element {
  return (
    <div className="flex items-center gap-3 p-1">
      <div className="shrink-0">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-display text-[16px] leading-tight text-fg">{title}</div>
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
    <div className="flex h-10 min-w-0 flex-1 items-center rounded-full bg-line/[0.06] pl-4 pr-1 transition-shadow focus-within:ring-2 focus-within:ring-accent">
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
          className="grid h-8 w-8 shrink-0 place-items-center text-muted transition-colors enabled:bg-accent enabled:text-accentInk enabled:hover:bg-accentHi disabled:opacity-60"
        >
          {busy ? <Spinner /> : <IconArrowLeft size={15} className="rotate-180" />}
        </button>
      )}
    </div>
  );
}

/**
 * Üstte ortada çıkan tek parça kart (doldurma, passkey ile giriş): üstte hap biçimli ana satır,
 * gerekirse altında ince bir çizgiyle ayrılmış alt bölüm (diğer hesaplar, başka cihaz…).
 * Tek satırken tam hap görünür; alt bölüm açıldıkça kart aşağı doğru uzar.
 */
export function TopCard({ row, footer }: { row: React.ReactNode; footer?: React.ReactNode }): JSX.Element {
  return (
    <div className={`animate-in relative w-full rounded-[26px] ${surface}`}>
      {/* rounded-[inherit]: içteki onay ışığı kartın köşesini izlesin */}
      <div className="flex items-center gap-3 rounded-[inherit] py-2 pl-2 pr-2.5">{row}</div>
      {footer && <div className="mx-1.5 border-t hairline px-0 pb-1.5 pt-1">{footer}</div>}
    </div>
  );
}

/**
 * Açılır bölüm: yüksekliği tak diye değişmez, ölçülen yükseklik ile 0 arasında yumuşakça kayar.
 * Açılış bitince yükseklik "auto"ya döner (içerik değişirse kendiliğinden uyar).
 * Kapalıyken içerik DOM'da kalır ama erişilemez (inert), böylece kapanış da canlandırılabilir.
 * Kartın iframe'i her karede bu yüksekliği izler (useReportHeight).
 */
export function Collapse({ open, children }: { open: boolean; children: React.ReactNode }): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // React 18 inert özelliğini tanımıyor; doğrudan DOM'a yazılır
    el.toggleAttribute('inert', !open);
    if (first.current) {
      first.current = false;
      el.style.height = open ? 'auto' : '0px';
      return;
    }
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const target = open ? el.scrollHeight : 0;
    if (reduce) {
      el.style.height = open ? 'auto' : '0px';
      return;
    }
    // Başlangıç: şu anki gerçek yükseklik (auto ise piksele çevrilir), sonra hedefe geçiş
    el.style.height = `${el.getBoundingClientRect().height}px`;
    void el.offsetHeight;
    el.style.height = `${target}px`;
    const end = (e: TransitionEvent): void => {
      if (e.target === el && e.propertyName === 'height' && open) el.style.height = 'auto';
    };
    el.addEventListener('transitionend', end);
    return () => el.removeEventListener('transitionend', end);
  }, [open]);
  return (
    <div
      ref={ref}
      aria-hidden={!open}
      className={`overflow-hidden transition-[height,opacity] duration-300 ease-spring ${open ? 'opacity-100' : 'opacity-0'}`}
    >
      {children}
    </div>
  );
}

/** Kartın alt bölümündeki küçük metin düğmesi. */
export const footBtn =
  'flex h-8 items-center gap-1 rounded-full px-3 text-[12px] font-medium text-muted transition-colors hover:bg-line/[0.05] hover:text-fg disabled:opacity-50';

/**
 * Onay çizgisi: kartın kenarında bir tur çizilen ince mor çizgi. Kart kabının (relative, yuvarlak) içine konur;
 * köşe yarıçapını kabın kendisinden okur, böylece hap ve kart biçimlerinde aynı kenarı izler.
 */
export function Saber(): JSX.Element {
  const ref = useRef<SVGSVGElement>(null);
  const [r, setR] = useState(24);
  useLayoutEffect(() => {
    const host = ref.current?.parentElement;
    if (host) setR(parseFloat(getComputedStyle(host).borderTopLeftRadius) || 24);
  }, []);
  return (
    <svg ref={ref} className="op-trace" aria-hidden="true">
      <defs>
        <filter id="op-trace-blur" x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="5" />
        </filter>
        <filter id="op-trace-shine" x="-20%" y="-50%" width="140%" height="200%">
          <feGaussianBlur stdDeviation="2.5" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      {/* Çizgiler kenarın tam üstünde: yarısı içte yarısı dışta. Alttan üste: hale · çizgi · parlak uç */}
      <rect className="glow" x="0" y="0" width="100%" height="100%" rx={r} ry={r} pathLength={1} filter="url(#op-trace-blur)" />
      <rect className="line" x="0" y="0" width="100%" height="100%" rx={r} ry={r} pathLength={1} />
      <rect className="head" x="0" y="0" width="100%" height="100%" rx={r} ry={r} pathLength={1} filter="url(#op-trace-shine)" />
    </svg>
  );
}

/** Çizgi çizilip kart kapanana kadar geçen süre (ms). */
export const SABER_MS = 1900;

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
  'inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap bg-line/[0.07] px-4 text-[13px] font-medium text-fg transition-colors hover:bg-line/[0.12] disabled:opacity-40';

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
        <div className="truncate font-display text-[18px] leading-tight text-fg">{title}</div>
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
          className="scrollbar-thin animate-in absolute inset-x-1.5 bottom-full z-20 mb-1 max-h-[200px] space-y-0.5 overflow-y-auto overscroll-contain rounded-[22px] border hairline bg-elevated p-[5px] shadow-pop"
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
                  sel ? 'bg-accentMuted/60' : 'hover:bg-line/[0.06]'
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

/**
 * "Which account?" when saving a password or passkey: this site's existing entries plus
 * "Save as new entry". `value` is an entry id or 'new'. Only names and titles are shown.
 */
export function AccountPicker({
  candidates,
  value,
  onChange,
  disabled = false,
}: {
  candidates: readonly SaveCandidate[];
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}): JSX.Element | null {
  if (candidates.length === 0) return null;
  const row = (sel: boolean): string =>
    `op-shape rounded-full flex w-full items-center gap-3 py-1.5 pl-1.5 pr-4 text-left transition-colors disabled:opacity-60 ${
      sel ? 'bg-accentMuted/60' : 'bg-line/[0.07] hover:bg-line/[0.1]'
    }`;
  return (
    <div role="radiogroup" aria-label={t('inlineChooseAccount')} className="space-y-0.5">
      <div className="px-5 pb-1 pt-1.5 text-[12px] text-muted">{t('inlineChooseAccount')}</div>
      <ScrollList max={174}>
      {candidates.map((c) => {
        const sel = c.id === value;
        const site = c.host.replace(/^www\./, '');
        const name = c.username || c.email || t('inlineNoUsername');
        const label = (x: SaveCandidate): string => `${x.username || x.email}|${[x.title, x.host].join('|')}|${x.passkeys}`;
        const twin = candidates.some((o) => o.id !== c.id && label(o) === label(c));
        const date = twin && c.updatedAt ? new Date(c.updatedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
        const sub = [c.title, site, date].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ');
        return (
          <button key={c.id} type="button" role="radio" aria-checked={sel} disabled={disabled} onClick={() => onChange(c.id)} className={row(sel)}>
            <Avatar name={c.username || c.email || c.title || site || '?'} size={30} circle />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium text-fg">{name}</span>
              <span className="block truncate text-[11px] text-muted">
                {sub}
                {c.passkeys > 0 ? ` · ${t('inlinePasskeyCount', c.passkeys)}` : ''}
              </span>
            </span>
            {sel && <IconCheck size={15} className="shrink-0 text-accent" />}
          </button>
        );
      })}
      </ScrollList>
      <button type="button" role="radio" aria-checked={value === 'new'} disabled={disabled} onClick={() => onChange('new')} className={row(value === 'new')}>
        <span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-line/[0.08] text-muted">
          <IconPlus size={15} />
        </span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-fg">{t('inlineSaveAsNew')}</span>
        {value === 'new' && <IconCheck size={15} className="shrink-0 text-accent" />}
      </button>
    </div>
  );
}
