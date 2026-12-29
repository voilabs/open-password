/** Tick the entries that are one account, choose the one to keep, merge. The others go to the trash. */
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { UUID, VaultEntry } from '@core/types';
import { accountLabel, haveDifferentPasskeyUsers, suggestedKeep } from '@core/duplicates';
import { Avatar, Button, Card, ErrorText, Muted, tap } from './kit';
import { IconCheck } from './icons';
import { appAlert } from './AppAlert';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';

export function MergePicker({ entries, ticked, onMerged }: { entries: readonly VaultEntry[]; ticked: readonly VaultEntry[]; onMerged?: (id: UUID) => void }) {
  const t = useT();
  const { c } = useTheme();
  const { merge } = useSession();
  const [picked, setPicked] = useState<ReadonlySet<UUID>>(() => new Set(ticked.map((e) => e.id)));
  const [choice, setChoice] = useState<UUID | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const chosen = entries.filter((e) => picked.has(e.id));
  const kept = chosen.find((e) => e.id === choice) ?? suggestedKeep(chosen);
  const ready = chosen.length > 1 && kept !== undefined;

  const toggle = (id: UUID) => {
    tap();
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };
  const run = async (keep: VaultEntry) => {
    setBusy(true);
    setErr(null);
    try {
      await merge(keep.id, chosen.filter((e) => e.id !== keep.id).map((e) => e.id));
      onMerged?.(keep.id);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: 6, padding: 12 }}>
      {entries.map((e) => {
        const on = picked.has(e.id);
        const keeps = ready && e.id === kept.id;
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
                <Muted>{[accountLabel(e) || t('inlineNoUsername'), passkeys ? t('inlinePasskeyCount', passkeys) : '', new Date(e.updatedAt).toLocaleDateString()].filter(Boolean).join(' · ')}</Muted>
              </View>
            </Pressable>
            {on && ready ? (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: keeps, disabled: busy }}
                disabled={busy}
                hitSlop={6}
                onPress={() => { tap(); setChoice(e.id); }}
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
        loading={busy}
        disabled={!ready}
        onPress={() =>
          kept && appAlert(t('dupConfirmTitle', chosen.length), t('dupConfirmMessage', kept.title), [
            { text: t('cancel'), style: 'cancel' },
            { text: t('dupMerge'), onPress: () => void run(kept) },
          ])
        }
      />
    </Card>
  );
}
