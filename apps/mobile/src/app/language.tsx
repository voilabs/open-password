import React from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { tap } from '../ui/kit';
import { IconCheck } from '../ui/icons';
import { useSession } from '../lib/session';
import { LANGUAGES, useT, type Lang } from '../lib/i18n';
import { useTheme } from '../lib/theme';

/** Dil seçici: "Otomatik" + tüm diller (eklentinin 50+ dili). */
export default function LanguagePicker() {
  const t = useT();
  const { c } = useTheme();
  const { settings, updateSettings } = useSession();
  const items: { value: Lang | 'auto'; label: string }[] = [
    { value: 'auto', label: t('langAuto') },
    ...(Object.keys(LANGUAGES) as Lang[]).map((l) => ({ value: l, label: LANGUAGES[l].label })).sort((a, b) => a.label.localeCompare(b.label)),
  ];
  return (
    <FlatList
      style={{ backgroundColor: c.bg }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 16, paddingBottom: 60 }}
      data={items}
      keyExtractor={(i) => i.value}
      ItemSeparatorComponent={() => <View style={{ height: 2 }} />}
      renderItem={({ item, index }) => {
        const first = index === 0, last = index === items.length - 1;
        const active = settings.lang === item.value;
        return (
          <Pressable
            onPress={() => { tap(); void updateSettings({ lang: item.value }); router.back(); }}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', minHeight: 50, paddingHorizontal: 18,
              backgroundColor: pressed ? c.surface : c.elevated,
              borderTopLeftRadius: first ? 26 : 6, borderTopRightRadius: first ? 26 : 6,
              borderBottomLeftRadius: last ? 26 : 6, borderBottomRightRadius: last ? 26 : 6,
            })}
          >
            <Text style={{ flex: 1, color: c.fg, fontSize: 16 }}>{item.label}</Text>
            {item.value !== 'auto' ? <Text style={{ color: c.muted, fontSize: 13, marginRight: 8 }}>{item.value}</Text> : null}
            {active ? <IconCheck size={18} color={c.accent} /> : null}
          </Pressable>
        );
      }}
    />
  );
}
