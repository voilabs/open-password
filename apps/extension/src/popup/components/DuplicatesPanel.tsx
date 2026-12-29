/**
 * Merge suggestions, shown in Settings and in the Security pane: entries of one vault that hold the
 * same account (sure) or may do so (maybe). Everything is ticked in advance; the user can untick
 * entries, choose which one stays (by last use, last change or by hand), and confirms every merge.
 * The others are merged into the kept entry and moved to the trash.
 */

import { useState } from 'react';
import {
  accountLabel, findDuplicateGroups, findInEachVault, findPossibleDuplicates, haveDifferentPasskeyUsers, likelySame, mergePlan,
  type KeepBy, type MergeChoice,
} from '@core/duplicates';
import type { UUID, VaultEntry } from '@core/types';
import type { LastUsed } from '@core/usage';
import { relTime, t } from '../../shared/i18n';
import { send } from '../../shared/messages';
import { Avatar } from '../../ui/brand';
import { useConfirm } from '../../ui/confirm';
import { IconCheck } from '../../ui/icons';
import { Button, Modal, Spinner } from '../../ui/ui';

export interface MergeSuggestions {
  readonly sure: readonly VaultEntry[][];
  readonly maybe: readonly VaultEntry[][];
}

/** @param entryVault with several vaults open: entry id → vault id (only entries of one vault are merged) */
export function mergeSuggestions(entries: readonly VaultEntry[], entryVault?: Readonly<Record<string, string>>): MergeSuggestions {
  const vaultOf = (id: UUID): string | undefined => entryVault?.[id];
  return { sure: findInEachVault(findDuplicateGroups, entries, vaultOf), maybe: findInEachVault(findPossibleDuplicates, entries, vaultOf) };
}

const keyOf = (group: readonly VaultEntry[]): string => group.map((e) => e.id).join(':');
const idsOf = (group: readonly VaultEntry[]): UUID[] => group.map((e) => e.id);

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

async function mergeInto(plan: { keep: VaultEntry; others: readonly VaultEntry[] }): Promise<UUID> {
  return (await send('mergeEntries', { keepId: plan.keep.id, mergeIds: idsOf(plan.others) })).id;
}

/** Whether the entry used last or the one changed last stays. */
function KeepByControl({ value, onChange }: { value: KeepBy; onChange: (by: KeepBy) => void }): JSX.Element {
  const options: ReadonlyArray<{ id: KeepBy; label: string }> = [
    { id: 'used', label: t('dupByUsed') },
    { id: 'changed', label: t('dupByChanged') },
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-[12px] text-muted">{t('dupKeepBy')}</span>
      <div role="radiogroup" aria-label={t('dupKeepBy')} className="flex rounded-full bg-line/[0.05] p-0.5">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            onClick={() => onChange(o.id)}
            className={`h-7 whitespace-nowrap rounded-full px-3 text-[12px] transition-colors ${value === o.id ? 'bg-elevated font-medium text-fg shadow-sm' : 'text-muted hover:text-fg'}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function DuplicatesPanel({
  suggestions: { sure, maybe },
  lastUsed,
  onSelect,
  onMerged,
}: {
  suggestions: MergeSuggestions;
  lastUsed: LastUsed;
  /** Opens an entry; without it the rows have no link to it. */
  onSelect?: (id: UUID) => void;
  onMerged: (id: UUID) => void;
}): JSX.Element {
  const confirm = useConfirm();
  const [by, setBy] = useState<KeepBy>('used');
  /** What the user changed, by group; a group that changes starts over. */
  const [choices, setChoices] = useState<Readonly<Record<string, MergeChoice>>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const choiceOf = (g: readonly VaultEntry[], ticked: readonly VaultEntry[]): MergeChoice => choices[keyOf(g)] ?? { ids: idsOf(ticked) };
  // Only what is certainly one account is merged in one go
  const plans = sure.flatMap((g) => mergePlan(g, choiceOf(g, g), by, lastUsed) ?? []).filter((p) => !haveDifferentPasskeyUsers([p.keep, ...p.others]));

  const mergeAll = async (): Promise<void> => {
    if (!(await confirm({ title: t('dupMergeAll', plans.length), message: t('dupMergeAllMessage'), confirmLabel: t('dupMerge') }))) return;
    setBusy(true);
    setErr('');
    let last: UUID | undefined;
    try {
      for (const plan of plans) last = await mergeInto(plan);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
    if (last) onMerged(last);
  };

  const card = (g: VaultEntry[], ticked: readonly VaultEntry[]): JSX.Element => (
    <div key={keyOf(g)} className="rounded-xl border hairline bg-line/[0.02] p-2">
      <MergePicker
        entries={g}
        choice={choiceOf(g, ticked)}
        onChoice={(c) => setChoices((all) => ({ ...all, [keyOf(g)]: c }))}
        by={by}
        lastUsed={lastUsed}
        disabled={busy}
        confirmFirst
        onSelect={onSelect}
        onMerged={onMerged}
      />
    </div>
  );

  if (sure.length + maybe.length === 0) return <p className="rounded-xl bg-line/[0.04] px-3 py-2.5 text-[13px] text-ok">{t('dupNone')}</p>;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1">
        <KeepByControl value={by} onChange={setBy} />
        {plans.length > 1 && (
          <Button className="shrink-0" disabled={busy} onClick={() => void mergeAll()}>
            {busy ? <Spinner /> : t('dupMergeAll', plans.length)}
          </Button>
        )}
      </div>
      {err && <p className="px-1 text-[12px] text-danger">{err}</p>}
      {sure.map((g) => card(g, g))}
      {maybe.length > 0 && (
        <>
          <h3 className="px-1 pt-3 text-[13px] font-medium text-muted">{t('dupMaybeTitle', maybe.length)}</h3>
          <p className="px-1 text-[12px] leading-snug text-muted">{t('dupMaybeDescription')}</p>
          {maybe.map((g) => card(g, likelySame(g)))}
        </>
      )}
    </div>
  );
}

/** Tick the entries that are one account, choose the one to keep, merge. */
function MergePicker({
  entries,
  choice,
  onChoice,
  by,
  lastUsed,
  disabled = false,
  confirmFirst = false,
  onSelect,
  onMerged,
}: {
  entries: readonly VaultEntry[];
  choice: MergeChoice;
  onChoice: (choice: MergeChoice) => void;
  by: KeepBy;
  lastUsed: LastUsed;
  disabled?: boolean;
  confirmFirst?: boolean;
  onSelect?: ((id: UUID) => void) | undefined;
  onMerged: (id: UUID) => void;
}): JSX.Element {
  const confirm = useConfirm();
  const [merging, setMerging] = useState(false);
  const [err, setErr] = useState('');
  const busy = disabled || merging;
  const chosen = entries.filter((e) => choice.ids.includes(e.id));
  const plan = mergePlan(entries, choice, by, lastUsed);

  const toggle = (id: UUID): void =>
    onChoice({ ...choice, ids: choice.ids.includes(id) ? choice.ids.filter((x) => x !== id) : [...choice.ids, id] });
  const merge = async (): Promise<void> => {
    if (!plan) return;
    if (confirmFirst && !(await confirm({ title: t('dupConfirmTitle', chosen.length), message: t('dupConfirmMessage', plan.keep.title), confirmLabel: t('dupMerge') }))) return;
    setMerging(true);
    setErr('');
    try {
      onMerged(await mergeInto(plan));
    } catch (e) {
      setErr((e as Error).message);
    }
    setMerging(false);
  };

  return (
    <div className="space-y-0.5">
      {entries.map((e) => {
        const on = choice.ids.includes(e.id);
        const keeps = e === plan?.keep;
        const passkeys = e.passkeys?.length ?? 0;
        const used = lastUsed[e.id];
        return (
          <div key={e.id} className={`flex items-center gap-1 rounded-lg pr-1.5 transition ${on ? 'bg-accentMuted/50' : 'hover:bg-line/[0.05]'}`}>
            <button
              type="button"
              role="checkbox"
              aria-checked={on}
              disabled={busy}
              onClick={() => toggle(e.id)}
              className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2 text-left"
            >
              <span
                aria-hidden
                className={`grid h-[18px] w-[18px] shrink-0 place-items-center rounded-md border transition-colors ${on ? 'border-accent bg-accent text-accentInk' : 'border-line/[0.25]'}`}
              >
                {on && <IconCheck size={12} />}
              </span>
              <Avatar name={e.title} url={e.urls[0]} icon={e.icon} size={24} />
              <span className="min-w-0 flex-1 text-[11px] leading-[1.45] text-muted">
                <span className="block truncate text-[13px] font-medium text-fg">{e.title}</span>
                <span className="block truncate">
                  {[accountLabel(e) || t('inlineNoUsername'), passkeys > 0 ? t('inlinePasskeyCount', passkeys) : ''].filter(Boolean).join(' · ')}
                </span>
                <span className="block" title={used ? new Date(used).toLocaleString() : undefined}>
                  {t('dupByUsed')}: {used ? relTime(used) : t('dupNoUse')}
                </span>
                <span className="block" title={new Date(e.updatedAt).toLocaleString()}>
                  {t('dupByChanged')}: {relTime(e.updatedAt)}
                </span>
              </span>
            </button>
            {on && plan && (
              <button
                type="button"
                aria-pressed={keeps}
                disabled={busy}
                onClick={() => onChoice({ ...choice, keep: e.id })}
                className={`h-7 shrink-0 whitespace-nowrap px-2.5 text-[11px] transition-colors ${keeps ? 'bg-accent text-accentInk' : 'text-muted hover:bg-line/[0.07] hover:text-fg'}`}
              >
                {t('dupKeepLabel')}
              </button>
            )}
            {onSelect && (
              <button type="button" onClick={() => onSelect(e.id)} className="shrink-0 px-1.5 text-[12px] text-muted hover:text-fg">
                {t('healthEditArrow')}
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
        <p className="min-w-0 flex-1 text-[12px] leading-snug text-muted">{plan && !confirmFirst ? t('dupConfirmMessage', plan.keep.title) : what(chosen)}</p>
        <Button variant={confirmFirst ? 'secondary' : 'primary'} className="shrink-0" disabled={!plan || busy} onClick={() => void merge()}>
          {merging ? <Spinner /> : t('dupMerge')}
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
  lastUsed,
  onMerged,
  onClose,
}: {
  entry: VaultEntry;
  others: readonly VaultEntry[];
  lastUsed: LastUsed;
  onMerged: (id: UUID) => void;
  onClose: () => void;
}): JSX.Element {
  const [by, setBy] = useState<KeepBy>('used');
  const [choice, setChoice] = useState<MergeChoice>(() => {
    const copies = findDuplicateGroups([entry, ...others]).find((g) => g.includes(entry));
    return { ids: idsOf(copies ?? (others.length === 1 ? [entry, ...others] : [entry])) };
  });
  return (
    <Modal open onClose={onClose} label={t('dupMerge')}>
      <div className="space-y-3 p-5">
        <h3 className="font-display text-[20px] leading-tight">{t('dupMerge')}</h3>
        <p className="text-[12px] leading-snug text-muted">{t('dupMaybeDescription')}</p>
        <KeepByControl value={by} onChange={setBy} />
        <MergePicker entries={[entry, ...others]} choice={choice} onChoice={setChoice} by={by} lastUsed={lastUsed} onMerged={onMerged} />
      </div>
    </Modal>
  );
}
