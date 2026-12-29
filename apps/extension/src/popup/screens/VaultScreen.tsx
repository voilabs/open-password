/**
 * Ana kasa ekranı — iki panelli düzen.
 *
 * Hız: popup açılışında tek bir `bootstrap` isteği atılır (durum + tüm kayıtlar +
 * sekme eşleşmeleri). Arama ve filtreleme tamamen bellekte yapılır; tuşa
 * basıldıkça background'a mesaj gitmez.
 */

import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { sameSiteEntries } from '@core/duplicates';
import { passwordStrength } from '@core/generator';
import { generateTotp } from '@core/totp';
import type { UUID, VaultEntry } from '@core/types';
import { getUILanguage, relTime, strengthLabel, t } from '../../shared/i18n';
import { send, type Bootstrap } from '../../shared/messages';
import { Avatar, Logo, vaultDot } from '../../ui/brand';
import { useConfirm } from '../../ui/confirm';
import {
  IconCheck,
  IconClock,
  IconCopy,
  IconEdit,
  IconExternal,
  IconEye,
  IconEyeOff,
  IconGlobe,
  IconInbox,
  IconKey,
  IconLock,
  IconMail,
  IconLogin,
  IconMerge,
  IconMore,
  IconNote,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconShield,
  IconStar,
  IconTrash,
  IconUpDown,
  IconUser,
  IconExpand,
  IconSelect,
  IconX,
} from '../../ui/icons';
import { Button, ErrorText, IconButton, Select, Spinner, type SelectOption, PaneHeader, useTransientError } from '../../ui/ui';
import { MergeDialog } from '../components/DuplicatesPanel';
import { PasswordGenerator } from '../components/PasswordGenerator';
import { VaultMenu, VaultNav, type Place } from '../components/VaultNav';
import { TotpBadge } from '../components/TotpBadge';
import { EntryEditor } from './EntryEditor';
import { HealthScreen } from './HealthScreen';

type BaseFilter = 'all' | 'fav' | 'totp' | 'trash';
type Filter = BaseFilter | `tag:${string}`;
type SortKey = 'updated' | 'title' | 'created';
type Pane =
  | { kind: 'view'; id: UUID }
  | { kind: 'edit'; id: UUID | null }
  | { kind: 'generator' }
  | { kind: 'health' }
  | { kind: 'empty' };

function getFilters(): Record<BaseFilter, string> {
  return { all: t('filterAll'), fav: t('filterFav'), totp: t('filterTotp'), trash: t('filterTrash') };
}
function getSorts(): Record<SortKey, string> {
  return { updated: t('sortUpdated'), title: t('sortTitle'), created: t('sortCreated') };
}

function filterLabel(f: Filter): string {
  return f.startsWith('tag:') ? `# ${f.slice(4)}` : getFilters()[f as BaseFilter];
}

function matches(e: VaultEntry, q: string): boolean {
  if (!q) return true;
  const lang = getUILanguage();
  return [e.title, e.username, e.email ?? '', ...e.urls, ...e.tags].some((f) => f.toLocaleLowerCase(lang).includes(q));
}

let clipboardTimer: ReturnType<typeof setTimeout> | undefined;

/** @param used the entry whose password or 2FA code this is: counts as its last use */
async function copy(text: string, clearAfterSec = 0, used?: UUID): Promise<void> {
  await navigator.clipboard.writeText(text);
  if (used) void send('entryUsed', { id: used }).catch(() => undefined);
  if (clipboardTimer) clearTimeout(clipboardTimer);
  if (clearAfterSec > 0) {
    clipboardTimer = setTimeout(() => {
      void navigator.clipboard.writeText('').catch(() => {});
    }, clearAfterSec * 1000);
  }
}

// ---------------------------------------------------------------------------
// Sağ tık menüsü (kaydı açmadan hızlı işlemler)
// ---------------------------------------------------------------------------

interface MenuAction {
  readonly label: string;
  readonly icon: JSX.Element;
  readonly run: () => void | Promise<void>;
  readonly danger?: boolean;
  readonly hint?: string;
}

function ContextMenu({
  x,
  y,
  groups,
  onClose,
}: {
  x: number;
  y: number;
  groups: MenuAction[][];
  onClose: () => void;
}): JSX.Element {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [done, setDone] = useState<string | null>(null);

  // Pencereden taşmasın
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({ left: Math.min(x, window.innerWidth - r.width - 8), top: Math.min(y, window.innerHeight - r.height - 8) });
    el.querySelector<HTMLButtonElement>('button')?.focus();
  }, [x, y]);

  useEffect(() => {
    const close = (e: Event): void => {
      if (e instanceof MouseEvent && ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
        const i = items.indexOf(document.activeElement as HTMLButtonElement);
        items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    window.addEventListener('mousedown', close, true);
    window.addEventListener('contextmenu', close, true);
    window.addEventListener('blur', onClose);
    window.addEventListener('keydown', key, true);
    document.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('mousedown', close, true);
      window.removeEventListener('contextmenu', close, true);
      window.removeEventListener('blur', onClose);
      window.removeEventListener('keydown', key, true);
      document.removeEventListener('scroll', onClose, true);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      className="animate-in fixed z-[60] w-64 rounded-[22px] border hairline bg-elevated p-1.5 text-[13px] shadow-pop"
      style={pos}
    >
      {groups.map((g, gi) => (
        <div key={gi} className={gi > 0 ? 'mt-1.5 border-t hairline pt-1.5' : ''}>
          {g.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              onClick={() => {
                // Kopyalama: kısa onay gösterip kapanır. Diğerleri (ör. Sil onayı) menü kapandıktan sonra açılır,
                // böylece onay penceresi menüyle üst üste binmez.
                if (!a.hint) {
                  onClose();
                  void a.run();
                  return;
                }
                void Promise.resolve(a.run()).then(() => {
                  setDone(a.label);
                  setTimeout(onClose, 450);
                });
              }}
              className={`flex h-8 w-full items-center gap-2.5 px-3 text-left outline-none transition-colors focus-visible:bg-line/[0.07] ${
                a.danger ? 'text-danger hover:bg-danger/10 focus-visible:bg-danger/10' : 'hover:bg-line/[0.06]'
              }`}
            >
              <span className={a.danger ? '' : 'text-muted'}>{done === a.label ? <IconCheck size={14} className="text-ok" /> : a.icon}</span>
              <span className="flex-1 whitespace-nowrap">{done === a.label ? t('copied') : a.label}</span>
              {a.hint && done !== a.label && <span className="max-w-[84px] truncate text-[11px] text-muted">{a.hint}</span>}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

/** Kaydın alan adı (www. olmadan); URL yoksa başlık. Gruplama anahtarı. */
function domainOf(e: VaultEntry): string {
  const u = e.urls[0];
  if (u) {
    try {
      return new URL(/^[a-z]+:\/\//i.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, '');
    } catch {
      /* geçersiz URL: başlığa düş */
    }
  }
  return e.title.trim().toLowerCase() || '—';
}

// ---------------------------------------------------------------------------
// Sol panel satırı
// ---------------------------------------------------------------------------

function ListItem({
  entry,
  active,
  menuOpen,
  checked,
  onClick,
  onMenu,
  index = 0,
  grouped = false,
  vault,
}: {
  entry: VaultEntry;
  vault?: { name: string; dot: string } | undefined;
  grouped?: boolean;
  index?: number;
  active: boolean;
  menuOpen: boolean;
  /** Set while selecting several */
  checked?: boolean | undefined;
  onClick: (e: React.MouseEvent) => void;
  onMenu: (x: number, y: number) => void;
}): JSX.Element {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!active) return;
    // Klavyeyle gezinirken odak eski öğede kalıyordu (odak çerçevesi orada görünüyordu)
    if (document.activeElement instanceof HTMLElement && document.activeElement.dataset.opItem !== undefined) {
      ref.current?.focus({ preventScroll: true });
    }
  }, [active]);
  return (
    <button
      ref={ref}
      type="button"
      role={checked === undefined ? undefined : 'checkbox'}
      aria-checked={checked}
      onClick={onClick}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu(e.clientX, e.clientY);
      }}
      onKeyDown={(e) => {
        // Klavye: menü tuşu veya Shift+F10
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault();
          const r = ref.current!.getBoundingClientRect();
          onMenu(r.left + 40, r.bottom - 4);
        }
      }}
      data-op-item={entry.id}
      style={{ '--i': index } as React.CSSProperties}
      // Kenarlık her öğede sabit (1px); yalnızca rengi değişir. Sınıf değişince tarayıcının varsayılan
      // açık gri kenar rengi görünmesin. Odak çerçevesi yok: seçim, klavye odağıyla birlikte hareket eder.
      className={`group relative flex h-12 w-full items-center gap-3 overflow-hidden rounded-full border border-transparent pl-2 pr-4 text-left outline-none focus-visible:!outline-none transition-[background-color] duration-200 ease-spring ${
        (checked ?? active)
          ? 'bg-accentMuted/60 text-fg'
          : menuOpen
            ? 'bg-line/[0.05]'
            : 'hover:bg-line/[0.04]'
      }`}
    >
      <span
        className={`absolute right-4 top-1/2 h-1.5 w-1.5 -translate-y-1/2 rounded-full bg-accent transition-[transform,opacity] duration-300 ease-spring ${
          active && !vault && checked === undefined ? 'scale-100 opacity-100' : 'scale-0 opacity-0'
        }`}
      />
      <span className="transition-transform duration-200 ease-spring">
        {checked === undefined ? (
          <Avatar name={entry.title} url={entry.urls[0]} icon={entry.icon} size={32} />
        ) : (
          <span className={`grid h-8 w-8 place-items-center rounded-full border ${checked ? 'border-accent bg-accent text-accentInk' : 'border-line/30'}`}>
            {checked && <IconCheck size={16} />}
          </span>
        )}
      </span>
      <div className="min-w-0 flex-1">
        {grouped ? (
          // Grup içinde alan adı başlıkta yazıyor: satır kullanıcı adını öne çıkarır
          <>
            <div className="flex items-center gap-1 truncate text-[14px] font-medium">
              <span className="truncate">{entry.username || entry.title}</span>
              {entry.favorite && <IconStar filled size={10} className="shrink-0 text-warn" />}
            </div>
            {entry.username && entry.title.toLowerCase() !== domainOf(entry) && (
              <div className="truncate text-[12px] text-muted">{entry.title}</div>
            )}
          </>
        ) : (
          <>
            <div className="flex items-center gap-1 truncate text-[14px] font-medium">
              {entry.title}
              {entry.favorite && <IconStar filled size={10} className="shrink-0 text-warn" />}
            </div>
            <div className="truncate text-[12px] text-muted">{entry.username || entry.email || '—'}</div>
          </>
        )}
      </div>
      {vault && (
        <span className="mr-3 flex max-w-[92px] shrink-0 items-center gap-1.5 text-[11px] text-muted" title={vault.name}>
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${vault.dot}`} aria-hidden />
          <span className="truncate">{vault.name}</span>
        </span>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Sağ panel: detay
// ---------------------------------------------------------------------------

function Row({
  icon,
  label,
  children,
  actions,
  onClick,
}: {
  icon: JSX.Element;
  label: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  onClick?: () => void;
}): JSX.Element {
  const [copied, setCopied] = useState(false);
  return (
    <div
      onClick={
        onClick &&
        (() => {
          onClick();
          setCopied(true);
          setTimeout(() => setCopied(false), 1000);
        })
      }
      className={`group flex items-start gap-3.5 rounded-xl px-3 py-2.5 transition-colors ${onClick ? 'cursor-pointer hover:bg-line/[0.04] active:scale-[.995]' : ''}`}
    >
      <div className="mt-[3px] text-muted">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="text-[12px] text-muted">{copied ? <span className="text-ok">{t('copied')}</span> : label}</div>
        <div className="break-words text-[14px]">{children}</div>
      </div>
      {actions && <div className="flex items-center opacity-0 transition group-hover:opacity-100">{actions}</div>}
    </div>
  );
}

const STRENGTH_COLOR = ['text-danger', 'text-danger', 'text-warn', 'text-ok', 'text-ok'] as const;

function Detail({
  entry,
  canFill,
  clipboardClearSeconds,
  onFill,
  onEdit,
  onMerge,
  onRestore,
  onDelete,
}: {
  entry: VaultEntry;
  canFill: boolean;
  clipboardClearSeconds: number;
  onFill: () => void;
  onEdit: () => void;
  /** Set when the vault holds other entries for this site. */
  onMerge?: (() => void) | undefined;
  onRestore?: () => void;
  onDelete: () => void;
}): JSX.Element {
  const [reveal, setReveal] = useState(false);
  const [menu, setMenu] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const strength = useMemo(() => passwordStrength(entry.password), [entry.password]);
  useEffect(() => {
    setReveal(false);
    setShowHistory(false);
  }, [entry.id]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b hairline px-5 py-4">
        <Avatar name={entry.title} url={entry.urls[0]} icon={entry.icon} size={46} />
        <h2 className="min-w-0 flex-1 truncate font-display text-[24px] leading-tight tracking-[-0.035em]">{entry.title}</h2>
        {entry.deletedAt ? (
          <div className="flex items-center gap-2">
            {onRestore && (
              <Button variant="secondary" onClick={onRestore}>
                {t('detailRestore')}
              </Button>
            )}
            <Button variant="danger" onClick={onDelete}>
              {t('detailPermanentDelete')}
            </Button>
          </div>
        ) : canFill ? (
          <Button onClick={onFill} className="px-5">
            {t('fill')}
          </Button>
        ) : (
          <Button variant="secondary" onClick={onEdit}>
            <IconEdit size={14} /> {t('edit')}
          </Button>
        )}
        <div className="relative">
          <IconButton label={t('detailMore')} onClick={() => setMenu((m) => !m)}>
            <IconMore size={18} />
          </IconButton>
          {menu && (
            <div
              className="animate-in absolute right-0 top-9 z-[60] w-44 overflow-hidden rounded-2xl border hairline bg-elevated p-1 text-[13px] shadow-card"
              onMouseLeave={() => setMenu(false)}
            >
              <button type="button" onClick={onEdit} className="flex h-8 w-full items-center gap-2.5 px-3 transition-colors hover:bg-line/[0.07]">
                <IconEdit size={14} /> {t('edit')}
              </button>
              {onMerge && (
                <button
                  type="button"
                  onClick={() => {
                    setMenu(false);
                    onMerge();
                  }}
                  className="flex h-8 w-full items-center gap-2.5 px-3 transition-colors hover:bg-line/[0.07]"
                >
                  <IconMerge size={14} /> {t('dupMerge')}
                </button>
              )}
              <button
                type="button"
                onClick={() => void copy(entry.password, clipboardClearSeconds, entry.id)}
                className="flex h-8 w-full items-center gap-2.5 px-3 transition-colors hover:bg-line/[0.07]"
              >
                <IconCopy size={14} /> {t('detailCopyPassword')}
              </button>
              <button
                type="button"
                onClick={onDelete}
                className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-danger hover:bg-danger/10"
              >
                <IconTrash size={14} /> {t('delete')}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto px-2 py-2">
        {entry.username && (
          <Row icon={<IconUser size={18} />} label={t('detailUsername')} onClick={() => void copy(entry.username)}>
            {entry.username}
          </Row>
        )}
        {entry.email && (
          <Row icon={<IconMail size={18} />} label={t('detailEmail')} onClick={() => void copy(entry.email!)}>
            {entry.email}
          </Row>
        )}
        {entry.password && (
          <Row
            icon={<IconKey size={18} />}
            label={t('storagePasswordLabel')}
            onClick={() => void copy(entry.password, clipboardClearSeconds, entry.id)}
            actions={
              <IconButton
                label={reveal ? t('hide') : t('show')}
                onClick={(e) => {
                  e.stopPropagation();
                  setReveal((r) => !r);
                }}
              >
                {reveal ? <IconEyeOff size={15} /> : <IconEye size={15} />}
              </IconButton>
            }
          >
            <span className={`font-mono ${reveal ? 'tracking-wide' : 'tracking-[0.2em]'}`}>
              {reveal ? entry.password : '•'.repeat(Math.min(entry.password.length, 14))}
            </span>
          </Row>
        )}
        {entry.passkeys && entry.passkeys.length > 0 && (
          <Row icon={<IconUser size={18} />} label={t('detailPasskey')}>
            {entry.passkeys.map((p) => (
              <div key={p.credentialId}>
                {p.userName || entry.username} <span className="text-muted">· {p.rpId}</span>
              </div>
            ))}
          </Row>
        )}
        {entry.totp && (
          <Row icon={<IconClock size={18} />} label={t('detailTotp')}>
            <div className="mt-0.5">
              <TotpBadge config={entry.totp} onCopied={() => void send('entryUsed', { id: entry.id }).catch(() => undefined)} />
            </div>
          </Row>
        )}
        {entry.password && (
          <Row icon={<IconShield size={18} className={STRENGTH_COLOR[strength.score]} />} label={t('detailPasswordStrength')}>
            {strengthLabel(strength.score)}
          </Row>
        )}
        {entry.urls.map((u) => (
          <Row
            key={u}
            icon={<IconGlobe size={18} />}
            label={t('detailWebsite')}
            onClick={() => void copy(u)}
            actions={
              <IconButton
                label={t('detailOpenInNewTab')}
                onClick={(e) => {
                  e.stopPropagation();
                  void chrome.tabs.create({ url: /^https?:\/\//.test(u) ? u : `https://${u}` });
                }}
              >
                <IconExternal size={15} />
              </IconButton>
            }
          >
            {u}
          </Row>
        ))}
        {entry.notes && (
          <Row icon={<IconNote size={18} />} label={t('editorNotesLabel')}>
            <span className="whitespace-pre-wrap">{entry.notes}</span>
          </Row>
        )}
        {entry.passwordHistory && entry.passwordHistory.length > 0 && (
          <div className="px-3 py-2">
            <button
              type="button"
              onClick={() => setShowHistory((h) => !h)}
              className="flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-[12px] font-medium text-muted transition hover:bg-line/[0.04] hover:text-fg"
            >
              <span>{t('detailPasswordHistory', entry.passwordHistory.length)}</span>
              <span>{showHistory ? t('hide') : t('show')}</span>
            </button>
            {showHistory && (
              <div className="mt-1 space-y-1">
                {entry.passwordHistory.map((h, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => void copy(h.password, clipboardClearSeconds)}
                    title={t('detailClickToCopy')}
                    className="flex w-full items-center justify-between rounded-lg bg-line/[0.03] px-2.5 py-1.5 text-left text-[12px] hover:bg-line/[0.07]"
                  >
                    <span className="font-mono">{reveal ? h.password : '••••••••••••'}</span>
                    <span className="text-[11px] text-muted">{relTime(h.changedAt)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="divide-y divide-line/[0.08] border-t hairline px-5 text-[14px]">
        <div className="flex justify-between py-2.5">
          <span>{t('detailLastModified')}</span>
          <span className="text-muted">{relTime(entry.updatedAt)}</span>
        </div>
        <div className="flex justify-between py-2.5">
          <span>{t('detailCreated')}</span>
          <span className="text-muted">{relTime(entry.createdAt)}</span>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ekran
// ---------------------------------------------------------------------------

export function VaultScreen({ initial, large, onLocked }: { initial: Bootstrap; /** In a browser tab instead of the popup */ large: boolean; onLocked: () => void }): JSX.Element {
  const [data, setData] = useState<Bootstrap>(initial);
  const [query, setQuery] = useState('');
  const lang = getUILanguage();
  const q = useDeferredValue(query.trim().toLocaleLowerCase(lang));
  const [filter, setFilter] = useState<Filter>('all');
  /** Kasa süzgeci: 'all' = açık tüm kasalar */
  const [vaultFilter, setVaultFilter] = useState<string>('all');
  const vaultList = data.state.vaults;
  const multi = !!data.entryVault && Object.keys(data.entryVault).length > 0 && vaultList.filter((v) => v.open).length > 1;
  const vaultInfo = (id: string | undefined): { name: string; dot: string } | undefined => {
    if (!multi || !id) return undefined;
    const i = vaultList.findIndex((v) => v.id === id);
    return i < 0 ? undefined : { name: vaultList[i]!.name, dot: vaultDot(i) };
  };
  const inVault = (e: VaultEntry): boolean => vaultFilter === 'all' || (data.entryVault?.[e.id] ?? data.state.activeVault) === vaultFilter;
  const [sort, setSort] = useState<SortKey>('updated');
  const [pane, setPane] = useState<Pane>(() =>
    // Otherwise the top of the list, picked below once it is sorted
    large && initial.entries.some((e) => e.id === location.hash.slice(1)) ? { kind: 'view', id: location.hash.slice(1) as UUID } :
    initial.resume ? { kind: 'edit', id: initial.resume.draft.entryId } :
    { kind: 'empty' },
  );
  // QR seçiminden dönüş taslağı yalnızca bir kez kullanılır
  const [resume, setResume] = useState(initial.resume);
  const [menu, setMenu] = useState(false);
  const [ctxMenu, setCtxMenu] = useState<{ entry: VaultEntry; x: number; y: number } | null>(null);
  const closeCtx = useCallback(() => setCtxMenu(null), []);
  /** The entry whose "Merge" was chosen. */
  const [merging, setMerging] = useState<VaultEntry | null>(null);
  const vaultOf = (e: VaultEntry): string => data.entryVault?.[e.id] ?? '';
  const mergeable = (e: VaultEntry): VaultEntry[] =>
    e.deletedAt ? [] : sameSiteEntries(e, data.entries.filter((x) => vaultOf(x) === vaultOf(e)));
  const [syncing, setSyncing] = useState(false);
  const [err, setErr] = useTransientError();
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  /** The entry to scroll to once it is selected */
  const reveal = useRef<UUID | null>(null);
  /** The ticked entries; null while not selecting */
  const [checked, setChecked] = useState<ReadonlySet<UUID> | null>(null);
  const lastChecked = useRef<UUID | null>(null);
  const [changing, setChanging] = useState(false);
  const confirm = useConfirm();

  const byId = useMemo(() => new Map([...data.entries, ...(data.trash ?? [])].map((e) => [e.id, e])), [data.entries, data.trash]);
  const suggestedSet = useMemo(() => new Set(data.suggested), [data.suggested]);
  const favorites = useMemo(() => data.entries.filter((e) => e.favorite).slice(0, 8), [data.entries]);
  const allTags = useMemo(() => {
    const set = new Set<string>();
    for (const e of data.entries) for (const t of e.tags) if (t.trim()) set.add(t.trim());
    return [...set].sort((a, b) => a.localeCompare(b, lang));
  }, [data.entries, lang]);

  const { suggestions, rest } = useMemo(() => {
    const cmp = (a: VaultEntry, b: VaultEntry): number => {
      if (sort === 'title') return a.title.localeCompare(b.title, lang);
      if (sort === 'created') return b.createdAt.localeCompare(a.createdAt);
      return b.updatedAt.localeCompare(a.updatedAt);
    };
    if (filter === 'trash') {
      const items = (data.trash ?? []).filter((e) => matches(e, q) && inVault(e)).sort(cmp);
      return { suggestions: [], rest: items };
    }
    const pass = (e: VaultEntry): boolean => {
      if (!matches(e, q) || !inVault(e)) return false;
      if (filter === 'all') return true;
      if (filter === 'fav') return e.favorite;
      if (filter === 'totp') return e.totp !== undefined;
      return e.tags.includes(filter.slice(4));
    };
    const s = q ? [] : data.suggested.map((id) => byId.get(id)).filter((e): e is VaultEntry => !!e && pass(e));
    const shown = new Set(s.map((e) => e.id));
    return { suggestions: s, rest: data.entries.filter((e) => !shown.has(e.id) && pass(e)).sort(cmp) };
  }, [data, q, filter, sort, byId, vaultFilter]);

  // Alan adına göre gruplar; grup sırası seçili sıralamadaki ilk kaydı izler. Aramada düz liste.
  const groups = useMemo(() => {
    if (q) return [{ domain: '', items: rest }];
    const m = new Map<string, VaultEntry[]>();
    for (const e of rest) {
      const d = domainOf(e);
      const g = m.get(d);
      if (g) g.push(e);
      else m.set(d, [e]);
    }
    return [...m].map(([domain, items]) => ({ domain, items }));
  }, [rest, q]);
  const visible = useMemo(() => [...suggestions, ...groups.flatMap((g) => g.items)], [suggestions, groups]);
  const selectedId = pane.kind === 'view' ? pane.id : pane.kind === 'edit' ? pane.id : null;
  const selected = selectedId ? byId.get(selectedId) : undefined;

  const handleError = useCallback(
    (e: unknown) => {
      const error = e as Error;
      if (error.name === 'LOCKED') onLocked();
      else setErr(error.message);
    },
    [onLocked],
  );

  const refresh = useCallback(async () => {
    try {
      const b = await send('bootstrap', {});
      if (b.state.status !== 'unlocked') return onLocked();
      setData(b);
    } catch (e) {
      handleError(e);
    }
  }, [handleError, onLocked]);

  // The popup reads the vault every time it opens; a tab does so when the user comes back to it
  useEffect(() => {
    if (!large) return;
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [large, refresh]);

  const sync = async (): Promise<void> => {
    setMenu(false);
    setSyncing(true);
    setErr('');
    try {
      await send('sync', {});
      await refresh();
    } catch (e) {
      handleError(e);
    } finally {
      setSyncing(false);
    }
  };

  const fill = async (entry: VaultEntry): Promise<void> => {
    if (!data.tab) return;
    try {
      const r = await send('autofill', { tabId: data.tab.id, entryId: entry.id });
      if (r.filled) window.close();
      else setErr(t('inlineNoFields'));
    } catch (e) {
      handleError(e);
    }
  };

  const remove = async (entry: VaultEntry): Promise<void> => {
    const permanent = Boolean(entry.deletedAt);
    const ok = await confirm({
      title: permanent ? t('vaultDeletePermanentTitle', entry.title) : t('vaultMoveToTrashTitle', entry.title),
      message: permanent
        ? t('vaultDeletePermanentMsg')
        : t('vaultMoveToTrashMsg'),
      confirmLabel: permanent ? t('detailPermanentDelete') : t('vaultMoveToTrashAction'),
      danger: true,
    });
    if (!ok) return;
    try {
      await send('deleteEntry', { id: entry.id, permanent });
      setPane({ kind: 'empty' });
      await refresh();
    } catch (e) {
      handleError(e);
    }
  };

  const restore = async (entry: VaultEntry): Promise<void> => {
    try {
      await send('restoreEntry', { id: entry.id });
      setPane({ kind: 'view', id: entry.id });
      await refresh();
    } catch (e) {
      handleError(e);
    }
  };

  // Klavye: / veya Ctrl+K arama, Ctrl+N yeni kayıt, ↑↓ gezinme, Enter doldur/kopyala, Esc temizle
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setPane({ kind: 'edit', id: null });
        return;
      }
      if (e.key === 'Escape' && (pane.kind === 'health' || pane.kind === 'generator')) {
        e.preventDefault();
        setPane({ kind: 'empty' });
        return;
      }
      if (checked && e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        stopSelecting();
        return;
      }
      if (pane.kind === 'edit' || pane.kind === 'generator' || pane.kind === 'health') return;
      // While selecting, Enter ticks the focused row instead of copying its password
      if (checked && e.key === 'Enter') return;
      const inSearch = document.activeElement === searchRef.current;
      if (e.key === '/' && !inSearch) {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const i = visible.findIndex((v) => v.id === selectedId);
        const next = visible[Math.min(Math.max(i + (e.key === 'ArrowDown' ? 1 : -1), 0), visible.length - 1)];
        if (next) {
          if (next.id !== selectedId) reveal.current = next.id;
          setPane({ kind: 'view', id: next.id });
        }
      } else if (e.key === 'Enter' && selected) {
        e.preventDefault();
        if (suggestedSet.has(selected.id)) void fill(selected);
        else void copy(selected.password, data.state.clipboardClearSeconds, selected.id);
      } else if (e.key === 'Escape' && query) {
        e.preventDefault();
        setQuery('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Arama sonucunda seçim görünmüyorsa ilk sonuca geç
  useLayoutEffect(() => {
    if (pane.kind !== 'view' && pane.kind !== 'empty') return;
    if (selectedId && visible.some((v) => v.id === selectedId)) return;
    setPane(visible[0] ? { kind: 'view', id: visible[0].id } : { kind: 'empty' });
  }, [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  // Another list starts at its top. Otherwise the list scrolls only for the arrow keys and a new entry.
  useLayoutEffect(() => {
    listRef.current?.scrollTo(0, 0);
  }, [q, filter, sort, vaultFilter]);
  useLayoutEffect(() => {
    if (reveal.current === null || reveal.current !== selectedId) return;
    const row = listRef.current?.querySelector(`[data-op-item="${reveal.current}"]`);
    if (!row) return;
    reveal.current = null;
    if (visible[0]?.id === selectedId) listRef.current?.scrollTo(0, 0);
    else row.scrollIntoView({ block: 'nearest' });
  }, [selectedId, visible]);

  const stopSelecting = useCallback(() => {
    setChecked(null);
    lastChecked.current = null;
  }, []);
  // A selection belongs to the place it was made in; searching keeps it
  useEffect(stopSelecting, [filter, vaultFilter, stopSelecting]);

  const toggleChecked = (id: UUID, range: boolean): void => {
    const next = new Set(checked);
    const from = range ? visible.findIndex((v) => v.id === lastChecked.current) : -1;
    if (from >= 0) {
      const to = visible.findIndex((v) => v.id === id);
      for (const v of visible.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(v.id);
    } else if (!next.delete(id)) next.add(id);
    lastChecked.current = id;
    setChecked(next);
  };
  const openItem = (e: VaultEntry, ev: React.MouseEvent): void => {
    if (checked || ev.ctrlKey || ev.metaKey) toggleChecked(e.id, ev.shiftKey);
    else setPane({ kind: 'view', id: e.id });
  };

  const allChecked = !!checked && visible.length > 0 && visible.every((v) => checked.has(v.id));
  const changeChecked = async (action: 'delete' | 'restore'): Promise<void> => {
    const ids = [...(checked ?? [])].filter((id) => byId.has(id));
    if (ids.length === 0 || changing) return;
    const permanent = filter === 'trash';
    if (action === 'delete') {
      const label = permanent ? t('detailPermanentDelete') : t('vaultMoveToTrashAction');
      const ok = await confirm({
        title: label,
        message: `${t('vaultSelectedCount', ids.length)}. ${permanent ? t('emptyWarn3') : t('vaultTrashManyMsg')}`,
        confirmLabel: label,
        danger: true,
      });
      if (!ok) return;
    }
    setChanging(true);
    try {
      if (action === 'restore') await send('restoreEntries', { ids });
      else await send('deleteEntries', { ids, permanent });
      stopSelecting();
      if (selectedId && ids.includes(selectedId)) setPane({ kind: 'empty' });
    } catch (e) {
      handleError(e);
    } finally {
      setChanging(false);
      await refresh();
    }
  };

  const toggleFavorite = async (entry: VaultEntry): Promise<void> => {
    const { id, createdAt: _c, updatedAt: _u, ...rest } = entry;
    try {
      await send('saveEntry', { id, input: { ...rest, favorite: !entry.favorite } });
      await refresh();
    } catch (e) {
      handleError(e);
    }
  };

  const menuGroups = (e: VaultEntry): MenuAction[][] => {
    const quick: MenuAction[] = [];
    if (suggestedSet.has(e.id)) quick.push({ label: t('ctxFillPage'), icon: <IconLogin size={14} />, run: () => fill(e) });
    if (e.username) quick.push({ label: t('ctxCopyUsername'), icon: <IconUser size={14} />, run: () => copy(e.username), hint: e.username });
    if (e.password) quick.push({ label: t('detailCopyPassword'), icon: <IconCopy size={14} />, run: () => copy(e.password, data.state.clipboardClearSeconds, e.id), hint: '••••' });
    if (e.totp) {
      const cfg = e.totp;
      quick.push({ label: t('ctxCopyTotp'), icon: <IconClock size={14} />, run: () => copy(generateTotp(cfg).code, 0, e.id), hint: generateTotp(cfg).code });
    }
    const url = e.urls[0];
    const more: MenuAction[] = [];
    if (url) more.push({ label: t('ctxOpenSite'), icon: <IconExternal size={14} />, run: () => void chrome.tabs.create({ url: /^https?:\/\//.test(url) ? url : `https://${url}` }) });
    more.push({ label: t('edit'), icon: <IconEdit size={14} />, run: () => setPane({ kind: 'edit', id: e.id }) });
    if (mergeable(e).length > 0) more.push({ label: t('dupMerge'), icon: <IconMerge size={14} />, run: () => setMerging(e) });
    more.push({ label: e.favorite ? t('editorRemoveFavorite') : t('editorAddFavorite'), icon: <IconStar size={14} filled={e.favorite} />, run: () => toggleFavorite(e) });
    return [quick, more, [{ label: t('delete'), icon: <IconTrash size={14} />, run: () => remove(e), danger: true }]].filter((g) => g.length > 0);
  };

  const place: Place = filter === 'trash' ? 'trash' : vaultFilter;
  const nav = {
    vaults: vaultList,
    place,
    total: data.entries.length,
    trashed: data.trash.length,
    onPlace: (p: Place) => {
      setVaultFilter(p === 'trash' ? 'all' : p);
      if (p === 'trash') setFilter('trash');
      else if (filter === 'trash') setFilter('all');
      // From a tool or an open form back to the list
      if (pane.kind === 'health' || pane.kind === 'generator') setPane({ kind: 'empty' });
    },
    onSwitched: onLocked,
  };
  const tools = (className: string): JSX.Element[] =>
    (
      [
        ['generator', <IconKey key="k" size={15} />, t('vaultTabGenerator')],
        ['health', <IconShield key="s" size={15} />, t('vaultTabSecurity')],
      ] as const
    ).map(([kind, icon, label]) => (
      <button
        key={kind}
        type="button"
        aria-pressed={pane.kind === kind}
        onClick={() => setPane({ kind })}
        className={`flex h-9 items-center gap-2 text-[13px] font-medium transition-colors duration-200 ${className} ${
          pane.kind === kind ? 'bg-accentMuted/60 text-fg' : 'bg-line/[0.06] text-muted hover:bg-line/[0.1] hover:text-fg'
        }`}
      >
        {icon}
        {label}
      </button>
    ));

  const filters = getFilters();
  const sorts = getSorts();

  return (
    <div className="flex h-full flex-col">
      {ctxMenu && <ContextMenu x={ctxMenu.x} y={ctxMenu.y} groups={menuGroups(ctxMenu.entry)} onClose={closeCtx} />}
      {merging && (
        <MergeDialog
          entry={merging}
          others={mergeable(merging)}
          lastUsed={data.lastUsed}
          onClose={() => setMerging(null)}
          onMerged={(id) => {
            setMerging(null);
            void refresh().then(() => setPane({ kind: 'view', id }));
          }}
        />
      )}
      {/* Üst çubuk */}
      <header className="flex items-center gap-3 px-4 pb-2 pt-3">
        <div className="hidden w-[220px] shrink-0 items-center gap-2.5 font-display text-[19px] tracking-[-0.03em] lg:flex">
          <Logo size={28} /> Open Password
        </div>
        <div className="lg:hidden">
          <VaultMenu {...nav} />
        </div>
        <div className="relative min-w-0 flex-1">
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('vaultSearchPlaceholder')}
            autoFocus
            spellCheck={false}
            className="peer h-9 w-full rounded-xl border border-transparent bg-line/[0.06] pl-9 pr-14 text-[14px] outline-none transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-200 ease-spring placeholder:text-muted hover:bg-line/[0.08] focus:border-accent/50 focus:bg-elevated focus:ring-2 focus:ring-accent/20"
          />
          <IconSearch size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted transition-colors peer-focus:text-fg" />
          <kbd className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md border hairline bg-line/[0.04] px-1.5 py-0.5 font-sans text-[11px] text-muted transition-opacity peer-focus:opacity-0">
            Ctrl K
          </kbd>
        </div>
        {!large && (
          <IconButton
            label={t('vaultLargeWindow')}
            onClick={() => {
              const id = pane.kind === 'view' ? `#${pane.id}` : '';
              void chrome.tabs.create({ url: chrome.runtime.getURL(`src/options/vault.html${id}`) }).then(() => window.close());
            }}
          >
            <IconExpand size={17} />
          </IconButton>
        )}
        <div className="relative">
          <IconButton label={t('vaultMenu')} onClick={() => setMenu((m) => !m)}>
            {syncing ? <Spinner /> : <IconMore size={20} />}
          </IconButton>
          {menu && (
            <div
              className="animate-in glass absolute right-0 top-10 z-[60] w-48 origin-top-right overflow-hidden rounded-[22px] border hairline p-1.5 text-[13px] shadow-pop"
              onMouseLeave={() => setMenu(false)}
            >
              {data.state.storageKind !== 'local' && (
                <button type="button" onClick={() => void sync()} className="flex h-8 w-full items-center gap-2.5 px-3 transition-colors hover:bg-line/[0.07]">
                  <IconRefresh size={14} /> {t('vaultSyncNow')}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenu(false);
                  void chrome.runtime.openOptionsPage();
                  if (!large) window.close();
                }}
                className="flex h-8 w-full items-center gap-2.5 px-3 transition-colors hover:bg-line/[0.07]"
              >
                <IconShield size={14} /> {t('vaultSettings')}
              </button>
              <button type="button" onClick={() => void send('lock', {}).then(onLocked)} className="flex h-8 w-full items-center gap-2.5 px-3 transition-colors hover:bg-line/[0.07]">
                <IconLock size={14} /> {t('vaultLock')}
              </button>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setPane({ kind: 'edit', id: null })}
          aria-label={t('vaultNewEntry')}
          title={t('vaultNewEntry')}
          className="btn-primary group grid h-9 w-9 shrink-0 place-items-center rounded-xl transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-200 ease-spring active:scale-90"
        >
          <IconPlus size={20} className="transition-transform duration-300 ease-spring" />
        </button>
      </header>

      {/* Favoriler şeridi */}
      {favorites.length > 0 && (
        <div className="scrollbar-none flex gap-1.5 overflow-x-auto px-4 pb-2">
          {favorites.map((f, i) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setPane({ kind: 'view', id: f.id })}
              style={{ '--i': i } as React.CSSProperties}
              className={`flex shrink-0 items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-[13px] transition-[color,background-color,border-color,box-shadow,transform,opacity] duration-200 ease-spring hover:shadow-soft ${
                selectedId === f.id ? 'border-accent/30 bg-accentMuted/60 text-fg' : 'hairline bg-transparent text-muted hover:bg-line/[0.05] hover:text-fg'
              }`}
            >
              <Avatar name={f.title} url={f.urls[0]} icon={f.icon} size={20} />
              {f.title}
            </button>
          ))}
        </div>
      )}

      {err && (
        <div className="px-4 pt-2">
          <ErrorText>{err}</ErrorText>
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-1 pb-3 pr-3">
        {/* Kasalar: geniş ekranda kenar çubuğu, dar ekranda üstteki menü */}
        <aside className="hidden w-[252px] shrink-0 flex-col px-3 pt-1 lg:flex">
          <div className="scrollbar-thin -mx-1 flex-1 overflow-y-auto px-1">
            <VaultNav {...nav} />
          </div>
          <div className="space-y-1 border-t hairline pt-3">{tools('w-full justify-start px-4')}</div>
        </aside>

        {/* Sol panel */}
        <aside className="flex w-[288px] shrink-0 flex-col overflow-hidden lg:w-[380px]">
          <div className="flex items-center gap-1.5 px-3 pb-1 pt-1">
            <Select<Filter>
              ariaLabel={t('vaultFilterAria')}
              align="left"
              className="min-w-0 flex-1"
              value={filter}
              onChange={setFilter}
              options={[
                ...(Object.keys(filters) as BaseFilter[]).filter((f) => f !== 'trash').map((f) => ({ value: f as Filter, label: filters[f] })),
                ...allTags.map((tg) => ({ value: `tag:${tg}` as Filter, label: `# ${tg}`, group: t('vaultTagsGroup') })),
              ]}
              renderTrigger={() => (
                <div className="flex h-9 w-full items-center gap-2 rounded-full bg-line/[0.06] px-3.5 text-[13px] transition-colors hover:bg-line/[0.1]">
                  <IconInbox size={15} className="shrink-0 text-muted" />
                  <span className="truncate">{filter === 'all' || filter === 'trash' ? t('vaultFilterAria') : filterLabel(filter)}</span>
                  <IconUpDown size={14} className="ml-auto shrink-0 text-muted" />
                </div>
              )}
            />
            <Select<SortKey>
              ariaLabel={t('vaultSortAria')}
              align="right"
              value={sort}
              onChange={setSort}
              options={(Object.keys(sorts) as SortKey[]).map((k): SelectOption<SortKey> => ({ value: k, label: sorts[k] }))}
              renderTrigger={() => (
                <div
                  className="grid h-9 w-9 place-items-center rounded-full bg-line/[0.06] text-muted transition-colors hover:bg-line/[0.1] hover:text-fg"
                  title={t('vaultSortTitle', sorts[sort])}
                >
                  <IconUpDown size={14} />
                </div>
              )}
            />
            <button
              type="button"
              aria-label={checked ? t('cancel') : t('vaultSelectMany')}
              title={checked ? t('cancel') : t('vaultSelectMany')}
              onClick={() => (checked ? stopSelecting() : setChecked(new Set()))}
              className={`grid h-9 w-9 shrink-0 place-items-center transition-colors ${checked ? 'bg-fg text-bg' : 'bg-line/[0.06] text-muted hover:bg-line/[0.1] hover:text-fg'}`}
            >
              {checked ? <IconX size={14} /> : <IconSelect size={16} />}
            </button>
          </div>

          <div ref={listRef} className="scrollbar-thin flex-1 space-y-0.5 overflow-y-auto px-3 pb-2">
            {suggestions.length > 0 && (
              <>
                <div className="flex items-center gap-1.5 px-2.5 pb-1 pt-3 text-[12px] font-medium text-muted">
                  {t('vaultForThisSite')}
                </div>
                {suggestions.map((e, i) => (
                  <ListItem
                    index={i}
                    key={e.id}
                    entry={e}
                    vault={vaultFilter === 'all' ? vaultInfo(data.entryVault?.[e.id]) : undefined}
                    active={e.id === selectedId}
                    menuOpen={ctxMenu?.entry.id === e.id}
                    checked={checked?.has(e.id)}
                    onClick={(ev) => openItem(e, ev)}
                    onMenu={(x, y) => setCtxMenu({ entry: e, x, y })}
                  />
                ))}
              </>
            )}
            <div className="px-2.5 pb-1 pt-3 text-[12px] font-medium text-muted">{q ? t('vaultResultsCount', rest.length) : filter === 'all' && place !== 'all' ? vaultList.find((v) => v.id === place)?.name : filterLabel(filter)}</div>
            {groups.map((g, gi) => {
              const offset = suggestions.length + groups.slice(0, gi).reduce((n, x) => n + x.items.length, 0);
              const head = g.items[0]!;
              return (
                <div key={g.domain || 'all'} className={g.domain ? 'pt-1' : ''}>
                  {g.domain && (
                    <div className="flex items-center gap-2 px-2.5 pb-0.5 pt-2 text-[12px] text-muted">
                      <Avatar name={g.domain} url={head.urls[0]} size={14} />
                      <span className="truncate font-medium">{g.domain}</span>
                      {g.items.length > 1 && <span className="ml-auto font-mono tabular-nums">{g.items.length}</span>}
                    </div>
                  )}
                  {g.items.map((e, i) => (
                    <ListItem
                      index={offset + i}
                      key={e.id}
                      entry={e}
                      vault={vaultFilter === 'all' ? vaultInfo(data.entryVault?.[e.id]) : undefined}
                      grouped={!!g.domain}
                      active={e.id === selectedId}
                      menuOpen={ctxMenu?.entry.id === e.id}
                    checked={checked?.has(e.id)}
                      onClick={(ev) => openItem(e, ev)}
                      onMenu={(x, y) => setCtxMenu({ entry: e, x, y })}
                    />
                  ))}
                </div>
              );
            })}
            {visible.length === 0 && (
              <p className="animate-in px-3 py-8 text-center text-[13px] text-muted">{q ? t('vaultNoMatches') : t('vaultNoEntries')}</p>
            )}
          </div>

          {checked && (
            <div className="animate-in space-y-2 px-3 pt-2">
              <div className="flex items-center justify-between gap-2 pl-2 text-[13px]">
                <span role="status" className="font-medium tabular-nums">{t('vaultSelectedCount', checked.size)}</span>
                <button
                  type="button"
                  disabled={visible.length === 0}
                  onClick={() => setChecked(allChecked ? new Set() : new Set([...checked, ...visible.map((v) => v.id)]))}
                  className="h-8 px-3 text-muted transition-colors hover:bg-line/[0.06] hover:text-fg"
                >
                  {allChecked ? t('vaultSelectNone') : t('vaultSelectAll')}
                </button>
              </div>
              <div className="flex gap-1.5">
                {filter === 'trash' && (
                  <button
                    type="button"
                    disabled={checked.size === 0 || changing}
                    onClick={() => void changeChecked('restore')}
                    className="flex h-9 min-w-0 flex-1 items-center justify-center gap-2 bg-line/[0.06] px-3 text-[13px] font-medium transition-colors hover:bg-line/[0.1] disabled:opacity-40"
                  >
                    <IconRefresh size={14} className="shrink-0" /> <span className="truncate">{t('detailRestore')}</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={checked.size === 0 || changing}
                  onClick={() => void changeChecked('delete')}
                  className="flex h-9 min-w-0 flex-1 items-center justify-center gap-2 bg-danger/10 px-3 text-[13px] font-medium text-danger transition-colors hover:bg-danger/20 disabled:opacity-40"
                >
                  {changing ? <Spinner /> : <IconTrash size={14} className="shrink-0" />} <span className="truncate">{t('delete')}</span>
                </button>
              </div>
            </div>
          )}

          {/* Araçlar: hap düğmeler */}
          <div className={`gap-1.5 px-3 pt-2 lg:hidden ${checked ? 'hidden' : 'flex'}`}>
            {tools('flex-1 justify-center whitespace-nowrap px-2 !text-[12px]')}
          </div>
        </aside>

        {/* Sağ panel */}
        <main className="panel min-w-0 flex-1 overflow-hidden shadow-soft">
          {pane.kind === 'view' && selected && (
            <div key={`view-${selected.id}`} className="animate-pane h-full">
              <Detail
                entry={selected}
                canFill={suggestedSet.has(selected.id)}
                clipboardClearSeconds={data.state.clipboardClearSeconds}
                onFill={() => void fill(selected)}
                onEdit={() => setPane({ kind: 'edit', id: selected.id })}
                onMerge={mergeable(selected).length > 0 ? () => setMerging(selected) : undefined}
                onRestore={() => void restore(selected)}
                onDelete={() => void remove(selected)}
              />
            </div>
          )}
          {pane.kind === 'edit' && (
            <div key={`edit-${pane.id ?? 'new'}`} className="animate-pane h-full">
              <EntryEditor
                entry={pane.id ? (byId.get(pane.id) ?? null) : null}
                defaultUrl={data.tab?.url}
                tabId={data.tab?.id}
                vaultId={vaultFilter !== 'all' ? vaultFilter : data.state.activeVault}
                vaults={vaultList.filter((v) => v.open)}
                resume={resume && pane.id === resume.draft.entryId ? resume : null}
                onClose={(changedId) => {
                  setResume(null);
                  if (changedId) {
                    if (!pane.id) reveal.current = changedId;
                    void refresh().then(() => setPane({ kind: 'view', id: changedId }));
                  } else {
                    setPane(pane.id ? { kind: 'view', id: pane.id } : { kind: 'empty' });
                  }
                }}
              />
            </div>
          )}
          {pane.kind === 'health' && (
            <div key="health" className="animate-pane h-full">
              <HealthScreen
                entries={data.entries}
                entryVault={data.entryVault}
                lastUsed={data.lastUsed}
                onSelect={(id) => setPane({ kind: 'view', id })}
                onMerged={() => void refresh()}
                onClose={() => setPane({ kind: 'empty' })}
              />
            </div>
          )}
          {pane.kind === 'generator' && (
            <div key="generator" className="animate-pane flex h-full flex-col">
              <PaneHeader icon={<IconKey size={18} />} title={t('vaultTabGenerator')} subtitle={t('vaultGenSubtitle')} />
              <div className="p-5">
                <PasswordGenerator onUse={(pw) => void copy(pw, data.state.clipboardClearSeconds)} useLabel={t('copy')} />
              </div>
            </div>
          )}
          {(pane.kind === 'empty' || (pane.kind === 'view' && !selected)) && (
            <div className="animate-in grid h-full place-items-center text-center">
              <div className="space-y-2">
                <div className="relative mx-auto grid h-12 w-12 place-items-center">
                  <div className="relative grid h-12 w-12 place-items-center rounded-2xl bg-line/[0.05] text-muted">
                    <IconKey size={24} />
                  </div>
                </div>
                <p className="text-[14px] font-medium">{t('vaultSelectEntry')}</p>
                <p className="text-[12px] text-muted">{t('vaultOrAddNew')}</p>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
