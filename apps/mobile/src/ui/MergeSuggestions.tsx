/** Entries that are, or may be, the same account: ticked in advance, ready to review and merge. Used in settings and in the security tab. */
import React, { useMemo, useState } from 'react';
import type { UUID, VaultEntry } from '@core/types';
import {
  findDuplicateGroups, findInEachVault, findPossibleDuplicates, haveDifferentPasskeyUsers, likelySame, mergePlan, type KeepBy, type MergeChoice,
} from '@core/duplicates';
import { Button, ErrorText, Label, Muted } from './kit';
import { KeepByChips, MergePicker } from './MergePicker';
import { appAlert } from './AppAlert';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useLastUsed } from '../lib/usage';

const keyOf = (g: readonly VaultEntry[]) => g.map((e) => e.id).join();

export function useMergeSuggestions() {
  const { entries, vaultOf } = useSession();
  return useMemo(
    () => ({ sure: findInEachVault(findDuplicateGroups, entries, vaultOf), maybe: findInEachVault(findPossibleDuplicates, entries, vaultOf) }),
    [entries, vaultOf],
  );
}

export function MergeSuggestions() {
  const t = useT();
  const { merge, entries } = useSession();
  const { sure, maybe } = useMergeSuggestions();
  const lastUsed = useLastUsed(entries);
  const [by, setBy] = useState<KeepBy>('used');
  /** What the user changed, by group; a group that changes starts over. */
  const [choices, setChoices] = useState<Readonly<Record<string, MergeChoice>>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const choiceOf = (g: readonly VaultEntry[], ticked: readonly VaultEntry[]): MergeChoice => choices[keyOf(g)] ?? { ids: ticked.map((e) => e.id as UUID) };
  // Only what is certainly one account is merged in one go
  const plans = sure.flatMap((g) => mergePlan(g, choiceOf(g, g), by, lastUsed) ?? []).filter((p) => !haveDifferentPasskeyUsers([p.keep, ...p.others]));

  const mergeAll = async () => {
    setBusy(true);
    setErr(null);
    try {
      for (const p of plans) await merge(p.keep.id, p.others.map((e) => e.id));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const picker = (g: VaultEntry[], ticked: readonly VaultEntry[]) => (
    <MergePicker
      key={keyOf(g)}
      entries={g}
      choice={choiceOf(g, ticked)}
      onChoice={(c) => setChoices((all) => ({ ...all, [keyOf(g)]: c }))}
      by={by}
      lastUsed={lastUsed}
      disabled={busy}
    />
  );

  if (!sure.length && !maybe.length) return null;
  return (
    <>
      <KeepByChips value={by} onChange={setBy} />
      <ErrorText>{err}</ErrorText>
      {sure.length ? (
        <>
          <Label>{t('dupTitle', sure.length)}</Label>
          <Muted style={{ marginHorizontal: 18, marginTop: 6 }}>{t('dupDescription')}</Muted>
          {plans.length > 1 ? (
            <Button
              title={t('dupMergeAll', plans.length)}
              loading={busy}
              onPress={() =>
                appAlert(t('dupMergeAll', plans.length), t('dupMergeAllMessage'), [
                  { text: t('cancel'), style: 'cancel' },
                  { text: t('dupMerge'), onPress: () => void mergeAll() },
                ])
              }
            />
          ) : null}
          {sure.map((g) => picker(g, g))}
        </>
      ) : null}
      {maybe.length ? (
        <>
          <Label>{t('dupMaybeTitle', maybe.length)}</Label>
          <Muted style={{ marginHorizontal: 18, marginTop: 6 }}>{t('dupMaybeDescription')}</Muted>
          {maybe.map((g) => picker(g, likelySame(g)))}
        </>
      ) : null}
    </>
  );
}
