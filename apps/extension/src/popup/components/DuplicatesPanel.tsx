/**
 * Duplicate logins (Security pane): entries of one vault that hold the same account. The user picks
 * which entry to keep and confirms; the others are merged into it and moved to the trash.
 * Entries of one site without an account name are listed apart: there the user also ticks which ones
 * belong together (MergePicker, also opened from an entry's menu).
 */

import { useMemo, useState } from 'react';
import { accountLabel, findDuplicateGroups, findInEachVault, findPossibleDuplicates, haveDifferentPasskeyUsers, likelySame, suggestedKeep } from '@core/duplicates';
import type { UUID, VaultEntry } from '@core/types';
import { t } from '../../shared/i18n';
import { send } from '../../shared/messages';
import { Avatar } from '../../ui/brand';
import { useConfirm } from '../../ui/confirm';
import { IconCheck } from '../../ui/icons';
import { Button, Modal, Spinner } from '../../ui/ui';

function what(group: readonly VaultEntry[]): string {
  const passwords = new Set(group.map((e) => e.password).filter(Boolean)).size;
  const passkeys = group.reduce((n, e) => n + (e.passkeys?.length ?? 0), 0);
  const totp = group.some((e) => e.totp);
  return [
    passwords > 0 ? t('dupPasswords', passwords) : '',
    passkeys > 0 ? t('inlinePasskeyCount', passkeys) : '',
    totp ? t('dupHasTotp') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

function Group({ group, onMerged, onSelect }: { group: VaultEntry[]; onMerged: (id: UUID) => void; onSelect: (id: UUID) => void }): JSX.Element {
  const confirm = useConfirm();
  const [keep, setKeep] = useState<UUID>(() => suggestedKeep(group)!.id);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const kept = group.find((e) => e.id === keep) ?? group[0]!;
  const account = [kept, ...group].map(accountLabel).find(Boolean) ?? kept.title;

  const merge = async (): Promise<void> => {
    const others = group.filter((e) => e.id !== kept.id);
    const ok = await confirm({
      title: t('dupConfirmTitle', group.length),
      message: t('dupConfirmMessage', kept.title),
      confirmLabel: t('dupMerge'),
    });
    if (!ok) return;
    setBusy(true);
    setErr('');
    try {
      const merged = await send('mergeEntries', { keepId: kept.id, mergeIds: others.map((e) => e.id) });
      onMerged(merged.id);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border hairline bg-line/[0.02] p-2">
      <div className="flex items-center gap-2 px-2 pb-1.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-medium">{account}</div>
          <div className="truncate text-[12px] text-muted">{what(group)}</div>
        </div>
        <Button variant="secondary" className="shrink-0" disabled={busy} onClick={() => void merge()}>
          {busy ? <Spinner /> : t('dupMerge')}
        </Button>
      </div>
      <div role="radiogroup" aria-label={t('dupKeepLabel')} className="space-y-0.5">
        <div className="px-2 text-[11px] text-muted">{t('dupKeepLabel')}</div>
        {group.map((e) => {
          const sel = e.id === kept.id;
          return (
            <div key={e.id} className={`flex items-center gap-1 rounded-lg transition ${sel ? 'bg-accentMuted/50' : 'hover:bg-line/[0.05]'}`}>
              <button
                type="button"
                role="radio"
                aria-checked={sel}
                disabled={busy}
                onClick={() => setKeep(e.id)}
                className="flex min-w-0 flex-1 items-center gap-3 px-2 py-1.5 text-left"
              >
                <Avatar name={e.title} url={e.urls[0]} icon={e.icon} size={24} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{e.title}</div>
                  <div className="truncate text-[11px] text-muted">
                    {[e.username || e.email, e.urls[0]?.replace(/^https?:\/\//, ''), new Date(e.updatedAt).toLocaleDateString()].filter(Boolean).join(' · ')}
                  </div>
                </div>
                {sel && <IconCheck size={14} className="shrink-0 text-accent" />}
              </button>
              <button type="button" onClick={() => onSelect(e.id)} className="shrink-0 px-2 text-[12px] text-muted hover:text-fg">
                {t('healthEditArrow')}
              </button>
            </div>
          );
        })}
      </div>
      {err && <p className="px-2 pt-1.5 text-[12px] text-danger">{err}</p>}
    </div>
  );
}

export function DuplicatesPanel({
  entries,
  entryVault,
  onSelect,
  onMerged,
}: {
  entries: readonly VaultEntry[];
  entryVault?: Readonly<Record<string, string>> | undefined;
  onSelect: (id: UUID) => void;
  onMerged: (id: UUID) => void;
}): JSX.Element {
  const groups = useMemo(() => findInEachVault(findDuplicateGroups, entries, (id) => entryVault?.[id]), [entries, entryVault]);
  const maybe = useMemo(() => findInEachVault(findPossibleDuplicates, entries, (id) => entryVault?.[id]), [entries, entryVault]);
  return (
    <section className="space-y-2">
      <h3 className="text-[13px] font-medium text-muted">{t('dupTitle', groups.length)}</h3>
      {groups.length === 0 ? (
        <p className="rounded-xl bg-line/[0.04] px-3 py-2.5 text-[13px] text-ok">{t('dupNone')}</p>
      ) : (
        <>
          <p className="px-1 text-[12px] leading-snug text-muted">{t('dupDescription')}</p>
          <div className="space-y-2">
            {groups.map((g) => (
              <Group key={g.map((e) => e.id).join(':')} group={g} onMerged={onMerged} onSelect={onSelect} />
            ))}
          </div>
        </>
      )}
      {maybe.length > 0 && (
        <>
          <h3 className="pt-3 text-[13px] font-medium text-muted">{t('dupMaybeTitle', maybe.length)}</h3>
          <p className="px-1 text-[12px] leading-snug text-muted">{t('dupMaybeDescription')}</p>
          <div className="space-y-2">
            {maybe.map((g) => (
              <div key={g.map((e) => e.id).join(':')} className="rounded-xl border hairline bg-line/[0.02] p-2">
                <MergePicker entries={g} ticked={likelySame(g).map((e) => e.id)} confirmFirst onMerged={onMerged} />
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

/** Tick the entries that are one account, choose the one to keep, merge. */
function MergePicker({
  entries,
  ticked,
  confirmFirst = false,
  onMerged,
}: {
  entries: readonly VaultEntry[];
  ticked: readonly UUID[];
  confirmFirst?: boolean;
  onMerged: (id: UUID) => void;
}): JSX.Element {
  const confirm = useConfirm();
  const [picked, setPicked] = useState<ReadonlySet<UUID>>(() => new Set(ticked));
  const [choice, setChoice] = useState<UUID | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const chosen = entries.filter((e) => picked.has(e.id));
  const kept = chosen.find((e) => e.id === choice) ?? suggestedKeep(chosen);
  const ready = chosen.length > 1 && kept !== undefined;

  const toggle = (id: UUID): void => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };
  const merge = async (): Promise<void> => {
    if (!ready) return;
    if (confirmFirst && !(await confirm({ title: t('dupConfirmTitle', chosen.length), message: t('dupConfirmMessage', kept.title), confirmLabel: t('dupMerge') }))) return;
    setBusy(true);
    setErr('');
    try {
      const merged = await send('mergeEntries', { keepId: kept.id, mergeIds: chosen.filter((e) => e.id !== kept.id).map((e) => e.id) });
      onMerged(merged.id);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="space-y-0.5">
      {entries.map((e) => {
        const on = picked.has(e.id);
        const keeps = ready && e.id === kept.id;
        const account = accountLabel(e) || t('inlineNoUsername');
        const passkeys = e.passkeys?.length ?? 0;
        return (
          <div key={e.id} className={`flex items-center gap-1 rounded-lg pr-1.5 transition ${on ? 'bg-accentMuted/50' : 'hover:bg-line/[0.05]'}`}>
            <button
              type="button"
              role="checkbox"
              aria-checked={on}
              disabled={busy}
              onClick={() => toggle(e.id)}
              className="flex min-w-0 flex-1 items-center gap-3 px-2 py-1.5 text-left"
            >
              <span
                aria-hidden
                className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md border transition-colors ${on ? 'border-accent bg-accent text-accentInk' : 'border-line/[0.25]'}`}
              >
                {on && <IconCheck size={12} />}
              </span>
              <Avatar name={e.title} url={e.urls[0]} icon={e.icon} size={24} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{e.title}</span>
                <span className="block truncate text-[11px] text-muted">
                  {[account, passkeys > 0 ? t('inlinePasskeyCount', passkeys) : '', new Date(e.updatedAt).toLocaleDateString()].filter(Boolean).join(' · ')}
                </span>
              </span>
            </button>
            {on && ready && (
              <button
                type="button"
                aria-pressed={keeps}
                disabled={busy}
                onClick={() => setChoice(e.id)}
                className={`h-7 shrink-0 whitespace-nowrap px-2.5 text-[11px] transition-colors ${keeps ? 'bg-accent text-accentInk' : 'text-muted hover:bg-line/[0.07] hover:text-fg'}`}
              >
                {t('dupKeepLabel')}
              </button>
            )}
          </div>
        );
      })}
      {haveDifferentPasskeyUsers(chosen) && (
        <p role="alert" className="px-2 pt-1.5 text-[12px] leading-snug text-danger">
          {t('dupDifferentPasskeys')}
        </p>
      )}
      <div className="flex items-center gap-3 px-2 pt-2">
        <p className="min-w-0 flex-1 text-[12px] leading-snug text-muted">{ready && !confirmFirst ? t('dupConfirmMessage', kept.title) : ''}</p>
        <Button variant={confirmFirst ? 'secondary' : 'primary'} className="shrink-0" disabled={!ready || busy} onClick={() => void merge()}>
          {busy ? <Spinner /> : t('dupMerge')}
        </Button>
      </div>
      {err && <p className="px-2 pt-1.5 text-[12px] text-danger">{err}</p>}
    </div>
  );
}

/** Opened from an entry's menu: that entry with the others of its site. */
export function MergeDialog({
  entry,
  others,
  onMerged,
  onClose,
}: {
  entry: VaultEntry;
  others: readonly VaultEntry[];
  onMerged: (id: UUID) => void;
  onClose: () => void;
}): JSX.Element {
  const copies = findDuplicateGroups([entry, ...others]).find((g) => g.includes(entry));
  const ticked = (copies ?? (others.length === 1 ? [entry, ...others] : [entry])).map((e) => e.id);
  return (
    <Modal open onClose={onClose} label={t('dupMerge')}>
      <div className="space-y-3 p-5">
        <h3 className="font-display text-[20px] leading-tight">{t('dupMerge')}</h3>
        <p className="text-[12px] leading-snug text-muted">{t('dupMaybeDescription')}</p>
        <MergePicker entries={[entry, ...others]} ticked={ticked} onMerged={onMerged} />
      </div>
    </Modal>
  );
}
