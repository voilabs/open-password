import React, { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import type { VaultEntry } from '@core/types';
import { analyzeVaultHealth } from '@core/health';
import { findDuplicateGroups, findInEachVault, findPossibleDuplicates, likelySame } from '@core/duplicates';
import { IconChevronDown } from '../../ui/icons';
import { LargeTitle, Avatar, Card, H, Label, Muted, Screen } from '../../ui/kit';
import { MergePicker } from '../../ui/MergePicker';
import { useSession } from '../../lib/session';
import { useT } from '../../lib/i18n';
import { useTheme } from '../../lib/theme';

function EntryLine({ e, note }: { e: VaultEntry; note?: string }) {
  const { c } = useTheme();
  return (
    <Pressable onPress={() => router.push({ pathname: '/entry/[id]', params: { id: e.id } })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Avatar title={e.title} url={e.urls[0]} icon={e.icon} size={32} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: c.fg, fontWeight: '600' }}>{e.title}</Text>
        {note ? <Muted>{note}</Muted> : null}
      </View>
      <View style={{ transform: [{ rotate: '-90deg' }] }}><IconChevronDown size={16} color={c.muted} /></View>
    </Pressable>
  );
}

export default function Health() {
  const t = useT();
  const { c } = useTheme();
  const { entries, vaultOf } = useSession();
  const r = useMemo(() => analyzeVaultHealth(entries), [entries]);
  const same = useMemo(() => findInEachVault(findDuplicateGroups, entries, vaultOf), [entries, vaultOf]);
  const maybe = useMemo(() => findInEachVault(findPossibleDuplicates, entries, vaultOf), [entries, vaultOf]);
  const color = r.score >= 80 ? c.ok : r.score >= 50 ? c.warn : c.danger;

  return (
    <Screen edges={["top"]}>
      <LargeTitle title={t("security")} />
      <Card style={{ alignItems: 'center', paddingVertical: 24 }}>
        <View style={{ width: 120, height: 120, borderRadius: 60, borderWidth: 8, borderColor: color, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: c.fg, fontSize: 36, fontWeight: '800' }}>{r.score}</Text>
        </View>
        <H size={18}>{t('healthScore')}</H>
        <Muted>{r.totalWithPassword} {t('password').toLowerCase()}</Muted>
      </Card>

      {same.length ? (
        <>
          <Label>{t('dupTitle', same.length)}</Label>
          <Muted style={{ marginHorizontal: 18, marginTop: 6 }}>{t('dupDescription')}</Muted>
          {same.map((g) => <MergePicker key={g.map((e) => e.id).join()} entries={g} ticked={g} />)}
        </>
      ) : null}
      {maybe.length ? (
        <>
          <Label>{t('dupMaybeTitle', maybe.length)}</Label>
          <Muted style={{ marginHorizontal: 18, marginTop: 6 }}>{t('dupMaybeDescription')}</Muted>
          {maybe.map((g) => <MergePicker key={g.map((e) => e.id).join()} entries={g} ticked={likelySame(g)} />)}
        </>
      ) : null}

      <Label>{t('weak')} · {r.weak.length}</Label>
      <Card>{r.weak.length ? r.weak.map((w) => <EntryLine key={w.entry.id} e={w.entry} note={w.label} />) : <Muted>{t('allGood')}</Muted>}</Card>

      <Label>{t('reused')} · {r.reused.length}</Label>
      <Card>
        {r.reused.length ? r.reused.map((g, i) => (
          <View key={i} style={{ gap: 8, paddingBottom: 6 }}>
            {g.entries.map((e) => <EntryLine key={e.id} e={e} note={`×${g.entries.length}`} />)}
          </View>
        )) : <Muted>{t('allGood')}</Muted>}
      </Card>

      <Label>{t('missingTotp')} · {r.missingTotp.length}</Label>
      <Card>{r.missingTotp.length ? r.missingTotp.map((e) => <EntryLine key={e.id} e={e} />) : <Muted>{t('allGood')}</Muted>}</Card>
    </Screen>
  );
}
