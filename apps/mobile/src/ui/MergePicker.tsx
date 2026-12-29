/** Tick the entries that are one account, choose the one to keep, merge. The others go to the trash. */
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { UUID, VaultEntry } from '@core/types';
import { accountLabel, haveDifferentPasskeyUsers, mergePlan, type KeepBy, type MergeChoice } from '@core/duplicates';
import type { LastUsed } from '@core/usage';
import { Avatar, Button, Card, Chips, ErrorText, Label, Muted, tap } from './kit';
import { IconCheck } from './icons';
import { appAlert } from './AppAlert';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';

/** Whether the entry used last or the one changed last stays. */
export function KeepByChips({ value, onChange }: { value: KeepBy; onChange: (by: KeepBy) => void }) {
  const t = useT();
  return (
    <>
      <Label>{t('dupKeepBy')}</Label>
      <Chips value={value} onChange={onChange} options={[{ value: 'used', label: t('dupByUsed') }, { value: 'changed', label: t('dupByChanged') }]} />
    </>
  );
}

const when = (at: number | string) => new Date(at).toLocaleString();

export function MergePicker({ entries, choice, onChoice, by, lastUsed, disabled = false, onMerged }: {
  entries: readonly VaultEntry[];
  choice: MergeChoice;
  onChoice: (choice: MergeChoice) => void;
  by: KeepBy;
  lastUsed: LastUsed;
  disabled?: boolean;
  onMerged?: (id: UUID) => void;
}) {
  const t = useT();
  const { c } = useTheme();
  const { merge } = useSession();
  const [merging, setMerging] = useState(false);
  const busy = disabled || merging;
  const [err, setErr] = useState<string | null>(null);
  const chosen = entries.filter((e) => choice.ids.includes(e.id));
  const plan = mergePlan(entries, choice, by, lastUsed);

  const toggle = (id: UUID) => {
    tap();
    onChoice({ ...choice, ids: choice.ids.includes(id) ? choice.ids.filter((x) => x !== id) : [...choice.ids, id] });
  };
  const run = async ({ keep, others }: { keep: VaultEntry; others: readonly VaultEntry[] }) => {
    setMerging(true);
    setErr(null);
    try {
      await merge(keep.id, others.map((e) => e.id));
      onMerged?.(keep.id);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setMerging(false);
    }
  };

  return (
    <Card style={{ gap: 6, padding: 12 }}>
      {entries.map((e) => {
        const on = choice.ids.includes(e.id);
        const keeps = e === plan?.keep;
        const passkeys = e.passkeys?.length ?? 0;
        return (
          <View key={e.id} style={{ borderRadius: 18, backgroundColor: on ? c.accentSoft : 'transparent' }}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: busy }}
              disabled={busy}
              onPress={() => toggle(e.id)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, minHeight: 48 }}
            >
              <View style={{ width: 22, height: 22, borderRadius: 7, borderWidth: 1.5, borderColor: on ? c.accent : c.muted, backgroundColor: on ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                {on ? <IconCheck size={14} color="#fff" /> : null}
              </View>
              <Avatar title={e.title} url={e.urls[0]} icon={e.icon} size={32} />
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ color: c.fg, fontWeight: '600' }}>{e.title}</Text>
                <Muted>{[accountLabel(e) || t('inlineNoUsername'), passkeys ? t('inlinePasskeyCount', passkeys) : ''].filter(Boolean).join(' · ')}</Muted>
                <Muted>{t('dupByUsed')}: {lastUsed[e.id] ? when(lastUsed[e.id]!) : t('dupNoUse')}</Muted>
                <Muted>{t('dupByChanged')}: {when(e.updatedAt)}</Muted>
              </View>
            </Pressable>
            {on && plan ? (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: keeps, disabled: busy }}
                disabled={busy}
                hitSlop={6}
                onPress={() => { tap(); onChoice({ ...choice, keep: e.id }); }}
                style={{ alignSelf: 'flex-start', marginLeft: 82, marginBottom: 8, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: keeps ? c.accent : c.fieldBg }}
              >
                <Text style={{ color: keeps ? '#fff' : c.fg, fontSize: 13, fontWeight: '500' }}>{t('dupKeepLabel')}</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {haveDifferentPasskeyUsers(chosen) ? <Text accessibilityRole="alert" style={{ color: c.danger, fontSize: 13, lineHeight: 18 }}>{t('dupDifferentPasskeys')}</Text> : null}
      <ErrorText>{err}</ErrorText>
      <Button
        small
        variant="secondary"
        title={t('dupMerge')}
        loading={merging}
        disabled={!plan || busy}
        onPress={() =>
          plan && appAlert(t('dupConfirmTitle', chosen.length), t('dupConfirmMessage', plan.keep.title), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('dupMerge'), onPress: () => void run(plan) },
          ])
        }
      />
    </Card>
  );
}
