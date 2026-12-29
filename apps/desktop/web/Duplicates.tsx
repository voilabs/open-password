/* Merging entries: tick the ones that are one account, choose the one to keep. The others go to the trash. */
import { useState, type ReactNode } from 'react';
import { accountLabel, findDuplicateGroups, findPossibleDuplicates, haveDifferentPasskeyUsers, likelySame, sameSiteEntries, suggestedKeep } from '../../../src/core/duplicates';
import type { VaultEntry } from '../../../src/core/types';
import { useT } from './i18n';

/** Merges `others` into `keep`. */
export type Merge = (keep: VaultEntry, others: VaultEntry[]) => Promise<void>;
type Icon = (entry: VaultEntry) => ReactNode;

const keyOf = (list: readonly VaultEntry[]) => list.map((e) => e.id).join();

function MergePicker({ entries, ticked, icon, onMerge }: { entries: readonly VaultEntry[]; ticked: readonly VaultEntry[]; icon: Icon; onMerge: Merge }) {
  const t = useT();
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(ticked.map((e) => e.id)));
  const [choice, setChoice] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const chosen = entries.filter((e) => picked.has(e.id));
  const kept = chosen.find((e) => e.id === choice) ?? suggestedKeep(chosen);
  const ready = chosen.length > 1 && kept !== undefined;
  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };
  const run = async () => {
    if (!ready || !confirm(`${t('dupConfirmTitle', { n: chosen.length })}\n\n${t('dupConfirmMessage', { title: kept.title })}`)) return;
    setBusy(true);
    setErr('');
    try { await onMerge(kept, chosen.filter((e) => e.id !== kept.id)); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <div className="mergecard">
      {entries.map((e) => {
        const on = picked.has(e.id);
        const keeps = ready && e.id === kept.id;
        return (
          <div key={e.id} className={`mergerow ${on ? 'on' : ''}`}>
            <label>
              <input type="checkbox" checked={on} disabled={busy} onChange={() => toggle(e.id)} />
              {icon(e)}
              <span className="item-text">
                <b>{e.title}</b>
                <small>{[accountLabel(e) || t('noUsername'), e.passkeys?.length ? `${t('passkeys')}: ${e.passkeys.length}` : '', new Date(e.updatedAt).toLocaleDateString()].filter(Boolean).join(' · ')}</small>
              </span>
            </label>
            {on && ready && <button className={`chip ${keeps ? 'on' : ''}`} aria-pressed={keeps} disabled={busy} onClick={() => setChoice(e.id)}>{t('dupKeep')}</button>}
          </div>
        );
      })}
      {haveDifferentPasskeyUsers(chosen) && <p className="small mergewarn" role="alert">{t('dupDifferentPasskeys')}</p>}
      {err && <p className="small mergewarn" role="alert">{err}</p>}
      <button className="btn ghost sm" disabled={!ready || busy} onClick={() => void run()}>{busy ? t('working') : t('merge')}</button>
    </div>
  );
}

/** Password health: logins that are the same account, then the ones that may be. */
export function Duplicates({ entries, icon, onMerge }: { entries: readonly VaultEntry[]; icon: Icon; onMerge: Merge }) {
  const t = useT();
  const same = findDuplicateGroups(entries);
  const maybe = findPossibleDuplicates(entries);
  const section = (title: string, text: string, groups: VaultEntry[][], ticked: (g: VaultEntry[]) => readonly VaultEntry[]) => groups.length > 0 && (
    <section className="mergelist">
      <h3>{title}</h3>
      <p className="muted small">{text}</p>
      {groups.map((g) => <MergePicker key={keyOf(g)} entries={g} ticked={ticked(g)} icon={icon} onMerge={onMerge} />)}
    </section>
  );
  return (
    <>
      {section(t('dupTitle', { n: same.length }), t('dupDescription'), same, (g) => g)}
      {section(t('dupMaybeTitle', { n: maybe.length }), t('dupMaybeDescription'), maybe, likelySame)}
    </>
  );
}

/** An entry's page: merge it with others of its site. Shows nothing when there are none. */
export function MergeWith({ entry, entries, icon, onMerge }: { entry: VaultEntry; entries: readonly VaultEntry[]; icon: Icon; onMerge: Merge }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const others = sameSiteEntries(entry, entries);
  if (!others.length) return null;
  if (!open) return <button className="btn ghost sm mergeopen" onClick={() => setOpen(true)}>{t('merge')}</button>;
  const all = [entry, ...others];
  const ticked = findDuplicateGroups(all).find((g) => g.includes(entry)) ?? (others.length === 1 ? all : [entry]);
  return (
    <section className="mergelist">
      <h3>{t('merge')}</h3>
      <p className="muted small">{t('dupMaybeDescription')}</p>
      <MergePicker key={keyOf(all)} entries={all} ticked={ticked} icon={icon} onMerge={onMerge} />
    </section>
  );
}
