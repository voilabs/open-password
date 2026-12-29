/* Merging entries: tick the ones that are one account, choose the one to keep. The others go to the trash. */
import { useState, type ReactNode } from 'react';
import { accountLabel, findDuplicateGroups, findPossibleDuplicates, haveDifferentPasskeyUsers, likelySame, mergePlan, sameSiteEntries, type KeepBy, type MergeChoice } from '../../../src/core/duplicates';
import type { UUID, VaultEntry } from '../../../src/core/types';
import { useI18n, useT } from './i18n';
import { lastUsed } from './platform';

/** Merges `others` into `keep`. */
export type Merge = (keep: VaultEntry, others: VaultEntry[]) => Promise<void>;
type Icon = (entry: VaultEntry) => ReactNode;

const keyOf = (list: readonly VaultEntry[]) => list.map((e) => e.id).join();
const idsOf = (list: readonly VaultEntry[]): UUID[] => list.map((e) => e.id);

export const countSuggestions = (entries: readonly VaultEntry[]) => findDuplicateGroups(entries).length + findPossibleDuplicates(entries).length;

/** Whether the entry used last or the one changed last stays. */
function KeepByControl({ value, onChange }: { value: KeepBy; onChange: (by: KeepBy) => void }) {
  const t = useT();
  return (
    <div className="chips keepby" role="radiogroup" aria-label={t('dupKeepBy')}>
      <span className="muted small">{t('dupKeepBy')}</span>
      {(['used', 'changed'] as const).map((by) => (
        <button key={by} role="radio" aria-checked={value === by} className={`chip ${value === by ? 'on' : ''}`} onClick={() => onChange(by)}>{t(by === 'used' ? 'dupByUsed' : 'dupByChanged')}</button>
      ))}
    </div>
  );
}

function MergePicker({ entries, choice, onChoice, by, disabled = false, icon, onMerge }: { entries: readonly VaultEntry[]; choice: MergeChoice; onChoice: (c: MergeChoice) => void; by: KeepBy; disabled?: boolean; icon: Icon; onMerge: Merge }) {
  const { t, lang } = useI18n();
  const [merging, setMerging] = useState(false);
  const busy = disabled || merging;
  const [err, setErr] = useState('');
  const chosen = entries.filter((e) => choice.ids.includes(e.id));
  const used = lastUsed();
  const plan = mergePlan(entries, choice, by, used);
  const when = (at: number | string) => new Date(at).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' });
  const toggle = (id: UUID) => onChoice({ ...choice, ids: choice.ids.includes(id) ? choice.ids.filter((x) => x !== id) : [...choice.ids, id] });
  const run = async () => {
    if (!plan || !confirm(`${t('dupConfirmTitle', { n: chosen.length })}\n\n${t('dupConfirmMessage', { title: plan.keep.title })}`)) return;
    setMerging(true);
    setErr('');
    try { await onMerge(plan.keep, plan.others); }
    catch (e) { setErr((e as Error).message); }
    finally { setMerging(false); }
  };
  return (
    <div className="mergecard">
      {entries.map((e) => {
        const on = choice.ids.includes(e.id);
        const keeps = e === plan?.keep;
        return (
          <div key={e.id} className={`mergerow ${on ? 'on' : ''}`}>
            <label>
              <input type="checkbox" checked={on} disabled={busy} onChange={() => toggle(e.id)} />
              {icon(e)}
              <span className="item-text">
                <b>{e.title}</b>
                <small>{[accountLabel(e) || t('noUsername'), e.passkeys?.length ? `${t('passkeys')}: ${e.passkeys.length}` : ''].filter(Boolean).join(' · ')}</small>
                <small>{t('dupByUsed')}: {used[e.id] ? when(used[e.id]!) : t('dupNoUse')}</small>
                <small>{t('dupByChanged')}: {when(e.updatedAt)}</small>
              </span>
            </label>
            {on && plan && <button className={`chip ${keeps ? 'on' : ''}`} aria-pressed={keeps} disabled={busy} onClick={() => onChoice({ ...choice, keep: e.id })}>{t('dupKeep')}</button>}
          </div>
        );
      })}
      {haveDifferentPasskeyUsers(chosen) && <p className="small mergewarn" role="alert">{t('dupDifferentPasskeys')}</p>}
      {err && <p className="small mergewarn" role="alert">{err}</p>}
      <button className="btn ghost sm" disabled={!plan || busy} onClick={() => void run()}>{merging ? t('working') : t('merge')}</button>
    </div>
  );
}

/** Settings and password health: logins that are the same account, then the ones that may be, ticked in advance. */
export function Duplicates({ entries, icon, onMerge }: { entries: readonly VaultEntry[]; icon: Icon; onMerge: Merge }) {
  const t = useT();
  const same = findDuplicateGroups(entries);
  const maybe = findPossibleDuplicates(entries);
  const [by, setBy] = useState<KeepBy>('used');
  /* what the user changed, by group; a group that changes starts over */
  const [choices, setChoices] = useState<Readonly<Record<string, MergeChoice>>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const choiceOf = (g: readonly VaultEntry[], ticked: readonly VaultEntry[]): MergeChoice => choices[keyOf(g)] ?? { ids: idsOf(ticked) };
  /* only what is certainly one account is merged in one go */
  const plans = same.flatMap((g) => mergePlan(g, choiceOf(g, g), by, lastUsed()) ?? []).filter((p) => !haveDifferentPasskeyUsers([p.keep, ...p.others]));
  const mergeAll = async () => {
    if (!confirm(`${t('dupMergeAll', { n: plans.length })}\n\n${t('dupMergeAllMessage')}`)) return;
    setBusy(true);
    setErr('');
    try { for (const p of plans) await onMerge(p.keep, p.others); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  const section = (title: string, text: string, groups: VaultEntry[][], ticked: (g: VaultEntry[]) => readonly VaultEntry[]) => groups.length > 0 && (
    <section className="mergelist">
      <h3>{title}</h3>
      <p className="muted small">{text}</p>
      {groups.map((g) => <MergePicker key={keyOf(g)} entries={g} choice={choiceOf(g, ticked(g))} onChoice={(c) => setChoices((all) => ({ ...all, [keyOf(g)]: c }))} by={by} disabled={busy} icon={icon} onMerge={onMerge} />)}
    </section>
  );
  if (!same.length && !maybe.length) return null;
  return (
    <>
      <div className="mergebar">
        <KeepByControl value={by} onChange={setBy} />
        {plans.length > 1 && <button className="btn primary sm" disabled={busy} onClick={() => void mergeAll()}>{busy ? t('working') : t('dupMergeAll', { n: plans.length })}</button>}
      </div>
      {err && <p className="small mergewarn" role="alert">{err}</p>}
      {section(t('dupTitle', { n: same.length }), t('dupDescription'), same, (g) => g)}
      {section(t('dupMaybeTitle', { n: maybe.length }), t('dupMaybeDescription'), maybe, likelySame)}
    </>
  );
}

/** An entry's page: merge it with others of its site. Shows nothing when there are none. */
export function MergeWith({ entry, entries, icon, onMerge }: { entry: VaultEntry; entries: readonly VaultEntry[]; icon: Icon; onMerge: Merge }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [by, setBy] = useState<KeepBy>('used');
  const [choice, setChoice] = useState<MergeChoice | null>(null);
  const others = sameSiteEntries(entry, entries);
  if (!others.length) return null;
  const all = [entry, ...others];
  if (!open) return <button className="btn ghost sm mergeopen" onClick={() => setOpen(true)}>{t('merge')}</button>;
  const ticked = findDuplicateGroups(all).find((g) => g.includes(entry)) ?? (others.length === 1 ? all : [entry]);
  return (
    <section className="mergelist">
      <h3>{t('merge')}</h3>
      <p className="muted small">{t('dupMaybeDescription')}</p>
      <KeepByControl value={by} onChange={setBy} />
      <MergePicker key={keyOf(all)} entries={all} choice={choice ?? { ids: idsOf(ticked) }} onChoice={setChoice} by={by} icon={icon} onMerge={onMerge} />
    </section>
  );
}
