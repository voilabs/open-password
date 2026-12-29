import React, { useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { VaultEntry } from '@core/types';
import { VaultDot, Avatar, Button, LargeTitle, Chips, Field, Metal, Muted } from '../../ui/kit';
import { IconChevronDown, IconClock, IconInbox, IconLock, IconPlus, IconSearch, IconStar } from '../../ui/icons';
import { useSession } from '../../lib/session';
import { useT } from '../../lib/i18n';
import { useTheme } from '../../lib/theme';
import { markUsed } from '../../lib/usage';
import { copySecret } from '../../lib/clipboard';

type Filter = 'all' | 'fav' | 'totp';

function matches(e: VaultEntry, q: string): boolean {
  if (!q) return true;
  const s = q.toLowerCase();
  return [e.title, e.username, e.email ?? '', ...e.urls, ...e.tags].some((x) => x.toLowerCase().includes(s));
}

export default function VaultList() {
  const t = useT();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { entries, sync, syncing, lock, settings, lastSyncError, vaults, vaultOf } = useSession();
  const [q, setQ] = useState('');
  const [vaultFilter, setVaultFilter] = useState<string>('all');
  const openVaults = vaults.filter((v) => v.open);
  const multi = openVaults.length > 1;
  // Açılabilecek kilitli kasalar (tercih kapalıysa kasa değiştirmek Ayarlar → Kasalar'dan)
  const lockedVaults = settings.keepVaultsUnlocked ? vaults.filter((v) => v.initialized && !v.open) : [];
  const vaultById = useMemo(() => new Map(vaults.map((v) => [v.id, v])), [vaults]);
  const [filter, setFilter] = useState<Filter>('all');

  const list = useMemo(
    () =>
      entries
        .filter((e) => matches(e, q))
        .filter((e) => vaultFilter === 'all' || vaultOf(e.id) === vaultFilter)
        .filter((e) => (filter === 'fav' ? e.favorite : filter === 'totp' ? !!e.totp : true))
        .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title)),
    [entries, q, filter, vaultFilter, vaultOf],
  );

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ padding: 16, paddingBottom: 8, gap: 10 }}>
        <LargeTitle title={t("vault")} right={<Button small variant="secondary" icon={(col) => <IconLock size={15} color={col} />} title={t("lock")} onPress={lock} />} />
        <Field placeholder={t('search')} value={q} onChangeText={setQ} clearButtonMode="while-editing" right={<View style={{ paddingRight: 8 }}><IconSearch size={17} color={c.muted} /></View>} />
        <Chips
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `${t('all')} · ${entries.length}` },
            { value: 'fav', label: t('favorites') },
            { value: 'totp', label: t('withTotp') },
          ]}
        />
        {lockedVaults.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {lockedVaults.map((v) => (
              <Pressable
                key={v.id}
                onPress={() => router.push({ pathname: '/unlock-vault', params: { id: v.id } })}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: c.fieldBg, opacity: pressed ? 0.6 : 1 })}
              >
                <IconLock size={13} color={c.muted} />
                <VaultDot index={v.index} size={7} />
                <Text style={{ color: c.fg, fontSize: 14, fontWeight: '500' }}>{v.name}</Text>
                <Text style={{ color: c.accent, fontSize: 14, fontWeight: '600' }}>{t('unlock')}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {multi ? (
          <Chips
            value={openVaults.some((v) => v.id === vaultFilter) ? vaultFilter : 'all'}
            onChange={setVaultFilter}
            options={[{ value: 'all', label: t('vaultsAll') }, ...openVaults.map((v) => ({ value: v.id, label: v.name }))]}
          />
        ) : null}
        {lastSyncError ? <Muted style={{ color: c.danger }}>{t('syncError')}: {lastSyncError}</Muted> : null}
      </View>
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={list}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 140 }}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={sync} tintColor={c.accent} colors={[c.accent]} />}
        ListEmptyComponent={
          <View style={{ alignItems: 'center', marginTop: 60, gap: 6 }}>
            <Metal radius={24} style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}><IconInbox size={24} color={c.muted} /></Metal>
            <Text style={{ color: c.fg, fontSize: 15, fontWeight: '600' }}>{t('empty')}</Text>
            <Muted>{t('emptyHint')}</Muted>
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: 2 }} />}
        renderItem={({ item, index }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/entry/[id]', params: { id: item.id } })}
            onLongPress={() => {
              if (!item.password) return;
              void copySecret(item.password, settings.clipboardClearSeconds, t('copied'));
              void markUsed(item.id);
            }}
            style={({ pressed }) => ({
              flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16,
              backgroundColor: pressed ? c.surface : c.elevated,
              borderTopLeftRadius: index === 0 ? 26 : 6, borderTopRightRadius: index === 0 ? 26 : 6,
              borderBottomLeftRadius: index === list.length - 1 ? 26 : 6, borderBottomRightRadius: index === list.length - 1 ? 26 : 6,
            })}
          >
            <Avatar title={item.title} url={item.urls[0]} icon={item.icon} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: c.fg, fontWeight: '600', fontSize: 17 }}>
                {item.title}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {multi ? (() => { const v = vaultById.get(vaultOf(item.id)); return v ? <><VaultDot index={v.index} size={7} /><Muted>{v.name}</Muted><Muted>·</Muted></> : null; })() : null}
                <Muted style={{ flexShrink: 1 }}>{item.username || item.email || item.urls[0] || ' '}</Muted>
              </View>
            </View>
            {item.favorite ? <IconStar size={15} color={c.accent} fill={c.accent} /> : null}
            {item.totp ? <IconClock size={15} color={c.muted} /> : null}
            <View style={{ transform: [{ rotate: '-90deg' }] }}><IconChevronDown size={15} color={c.muted} strokeWidth={2.4} /></View>
          </Pressable>
        )}
      />
      <Pressable
        onPress={() => router.push('/entry/edit')}
        style={({ pressed }) => ({
          position: 'absolute', right: 20, bottom: Platform.OS === 'ios' ? 96 : Math.max(insets.bottom, 10) + 82, width: 56, height: 56, borderRadius: 28,
          backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', transform: [{ scale: pressed ? 0.94 : 1 }],
          shadowColor: '#000', shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 8, zIndex: 10,
        })}
        accessibilityLabel={t('newEntry')}
      >
        <IconPlus size={26} color="#fff" strokeWidth={2.2} />
      </Pressable>
    </SafeAreaView>
  );
}
