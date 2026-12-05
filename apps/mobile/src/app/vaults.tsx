import React, { useState } from 'react';
import { showActionSheet } from '../ui/ActionSheet';
import { Alert, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { appAlert } from '../ui/AppAlert';
import { router } from 'expo-router';
import { storageLabel } from '@core/storage';
import { Button, ErrorText, Group, Label, Muted, Screen, tap, vaultColor } from '../ui/kit';
import { IconCheck, IconChevronDown, IconPlus } from '../ui/icons';
import { useSession, type VaultInfo } from '../lib/session';
import { DEFAULT_VAULT_ID } from '../lib/settings';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';

/** Kasa simgesi: kasa rengiyle dolu daire + baş harf. */
function VaultBadge({ v, size = 40 }: { v: VaultInfo; size?: number }) {
  const { c } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: vaultColor(c.accent, v.index), alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontSize: size * 0.42, fontWeight: '700' }}>{(v.name.trim()[0] ?? '?').toUpperCase()}</Text>
    </View>
  );
}

/** Durum hapı: açık (yeşil), kilitli (gri), kurulmamış (turuncu). */
function StatusPill({ v }: { v: VaultInfo }) {
  const t = useT();
  const { c } = useTheme();
  const [label, col] = !v.initialized ? [t('vaultsNotSetUp'), c.warn] : v.open ? [t('vaultsOpen'), c.ok] : [t('vaultsLocked'), c.muted];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: c.fieldBg }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: col }} />
      <Text style={{ color: c.muted, fontSize: 12, fontWeight: '500' }}>{label}</Text>
    </View>
  );
}

function VaultRow({ v, onRename }: { v: VaultInfo; onRename: (v: VaultInfo) => void }) {
  const t = useT();
  const { c } = useTheme();
  const s = useSession();
  const isDefault = v.id === s.activeVaultId;

  const remove = () =>
    appAlert(t('vaultsRemove'), t('vaultsRemoveConfirm', v.name), [
      { text: t('cancel'), style: 'cancel' },
      { text: t('delete'), style: 'destructive', onPress: () => void s.removeVault(v.id) },
    ]);

  /** Satıra dokununca sistem eylem menüsü. */
  const actions = () => {
    const items: { label: string; run: () => void; destructive?: boolean }[] = [];
    if (v.initialized && !v.open) items.push({ label: t('unlock'), run: () => router.push({ pathname: '/unlock-vault', params: { id: v.id } }) });
    if (!isDefault) items.push({ label: v.initialized ? t('vaultsMakeDefault') : t('continue'), run: () => void s.switchVault(v.id) });
    items.push({ label: t('vaultsRename'), run: () => onRename(v) });
    if (v.id !== DEFAULT_VAULT_ID) items.push({ label: t('vaultsRemove'), run: remove, destructive: true });
    void showActionSheet({ title: v.name, options: items.map((i) => ({ label: i.label, destructive: i.destructive })), cancel: t('cancel') }).then((i) => {
      if (i != null) items[i]?.run();
    });
  };

  const meta = [v.count != null ? t('vaultsCount', v.count) : null, v.initialized ? storageLabel(v.storage) : null].filter(Boolean).join(' · ');

  // Kilitli kasaya dokunmak doğrudan kilit açmaya götürür; diğer eylemler uzun basışta.
  const primary = () => (v.initialized && !v.open ? router.push({ pathname: '/unlock-vault', params: { id: v.id } }) : actions());

  return (
    <Pressable onPress={() => { tap(); primary(); }} onLongPress={() => { tap(); actions(); }} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 }}>
        <VaultBadge v={v} />
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text numberOfLines={1} style={{ color: c.fg, fontSize: 17, fontWeight: '600', flexShrink: 1 }}>{v.name}</Text>
            {isDefault ? <IconCheck size={16} color={c.accent} strokeWidth={2.6} /> : null}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <StatusPill v={v} />
            {meta ? <Muted>{meta}</Muted> : null}
          </View>
        </View>
        <View style={{ transform: [{ rotate: '-90deg' }] }}><IconChevronDown size={15} color={c.muted} strokeWidth={2.4} /></View>
      </View>
    </Pressable>
  );
}

/** Kasalar: varsayılanı seç, yeniden adlandır, kaldır, yeni kasa ekle. */
export default function Vaults() {
  const t = useT();
  const { c } = useTheme();
  const s = useSession();
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState<VaultInfo | null>(null);
  const [name, setName] = useState('');
  const [err, setErr] = useState<string | null>(null);

  const startRename = (v: VaultInfo) => {
    if (Platform.OS === 'ios') {
      Alert.prompt(t('vaultsRename'), undefined, [
        { text: t('cancel'), style: 'cancel' },
        { text: t('save'), onPress: (n?: string) => void s.renameVault(v.id, n ?? '') },
      ], 'plain-text', v.name);
    } else {
      setAdding(false);
      setRenaming(v);
      setName(v.name);
    }
  };

  const submit = async () => {
    setErr(null);
    try {
      if (renaming) await s.renameVault(renaming.id, name);
      else await s.addVault(name);
      setAdding(false);
      setRenaming(null);
      setName('');
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const editing = adding || renaming;
  const def = s.vaults.find((v) => v.id === s.activeVaultId);

  return (
    <Screen>
      {def ? (
        <View style={{ alignItems: 'center', gap: 8, paddingVertical: 8 }}>
          <VaultBadge v={def} size={72} />
          <Text style={{ color: c.fg, fontSize: 22, fontWeight: '700' }}>{def.name}</Text>
          <Muted>{t('vaultsDefault')} · {def.open ? t('vaultsCount', def.count ?? 0) : t('vaultsLocked')}</Muted>
        </View>
      ) : null}

      <Label>{t('vaultsTitle')}</Label>
      <Group>
        {s.vaults.map((v) => <VaultRow key={v.id} v={v} onRename={startRename} />)}
        {editing ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
            <TextInput
              autoFocus
              value={name}
              onChangeText={setName}
              onSubmitEditing={submit}
              returnKeyType="done"
              maxLength={40}
              placeholder={t('vaultsNamePlaceholder')}
              placeholderTextColor={c.muted}
              selectionColor={c.accent}
              style={{ flex: 1, color: c.fg, fontSize: 17, paddingVertical: 8 }}
            />
            <Button small variant="primary" title={renaming ? t('save') : t('vaultsAdd')} onPress={submit} />
          </View>
        ) : (
          <Pressable onPress={() => { tap(); setRenaming(null); setName(''); setAdding(true); }} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <IconPlus size={20} color={c.accent} strokeWidth={2.4} />
            </View>
            <Text style={{ color: c.accent, fontSize: 17, fontWeight: '600' }}>{t('vaultsAdd')}</Text>
          </Pressable>
        )}
      </Group>
      <ErrorText>{err}</ErrorText>
      <Muted style={{ marginHorizontal: 18 }}>{t('vaultsSettingsDesc')}</Muted>
      {editing ? <Muted style={{ marginHorizontal: 18 }}>{t('vaultsAddHint')}</Muted> : null}
    </Screen>
  );
}
