import React, { useEffect, useState } from 'react';
import { Linking, Pressable, Text, View, Platform } from 'react-native';
import { appAlert } from '../../ui/AppAlert';
import { router } from 'expo-router';
import { biometricAvailable, getLockFallback, setLockFallback } from '../../lib/bioKeys';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';
import Constants from 'expo-constants';
import { storageLabel } from '@core/storage';
import { exportVaultCsv, exportVaultJson, parseImportFile, parseImportText } from '@core/transfer';
import type { VaultEntryInput } from '@core/types';
import { OpAutofill } from '../../../modules/op-autofill';
import { IconChevronDown, IconClock, IconCopy, IconExternal, IconGlobe, IconInbox, IconKey, IconLock, IconNote, IconRefresh, IconSearch, IconSparkles, IconTrash, IconUser } from '../../ui/icons';
import { NavItem, PickItem, SwitchItem } from '../../ui/SettingsRow';
import { useMergeSuggestions } from '../../ui/MergeSuggestions';
import { LargeTitle, Group, Label, Logo, Muted, Screen, VaultDot } from '../../ui/kit';
import { useSession } from '../../lib/session';
import { LANGUAGES, useT } from '../../lib/i18n';
import { useTheme } from '../../lib/theme';

export default function Settings() {
  const t = useT();
  const { c } = useTheme();
  const s = useSession();
  const { settings, updateSettings } = s;
  const { sure, maybe } = useMergeSuggestions();
  const [bioAvailable, setBioAvailable] = useState(false);
  const [lockFb, setLockFb] = useState(false);

  const refreshBio = () => void biometricAvailable().then(setBioAvailable, () => setBioAvailable(false));
  useEffect(() => {
    refreshBio();
    void getLockFallback().then(setLockFb);
  }, []);

  const toggleLockFb = async (on: boolean) => {
    await setLockFallback(on);
    setLockFb(on);
    refreshBio();
  };

  const toggleBio = async (on: boolean) => {
    try {
      await s.setBiometric(on);
    } catch (e) {
      if ((e as Error).name === 'BioCancelledError') return; // kullanıcı vazgeçti
      appAlert(t('error'), (e as Error).message);
    }
  };

  const doExport = async (kind: 'csv' | 'json') => {
    appAlert(kind === 'csv' ? t('exportCsv') : t('exportJson'), t('exportWarn'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('ok'),
        onPress: async () => {
          const f = new File(Paths.cache, `open-password-export.${kind}`);
          if (f.exists) f.delete();
          f.create();
          f.write(kind === 'csv' ? exportVaultCsv(s.entries) : exportVaultJson(s.entries));
          await Sharing.shareAsync(f.uri, { mimeType: kind === 'csv' ? 'text/csv' : 'application/json' });
          // Paylaşımdan sonra şifresiz kopyayı sil
          setTimeout(() => f.exists && f.delete(), 60_000);
        },
      },
    ]);
  };

  const doImport = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ['text/*', 'application/json', 'text/csv', '*/*'], copyToCacheDirectory: true });
    if (res.canceled) return;
    try {
      const f = new File(res.assets[0].uri);
      const items = await parseImportFile(await f.bytes());
      if (f.exists) f.delete();
      await addImported(items);
    } catch (e) {
      if ((e as Error).name === 'BioCancelledError') return; // kullanıcı vazgeçti
      appAlert(t('error'), (e as Error).message);
    }
  };

  const addImported = async (items: VaultEntryInput[]) => {
    for (const it of items) await s.add(it);
    const passkeys = items.reduce((n, i) => n + (i.passkeys?.length ?? 0), 0);
    appAlert(t('importExport'), `${items.length} ${t('imported')}${passkeys ? ` · ${passkeys} passkey` : ''}`);
  };

  // Android credential transfer: Google Password Manager vb. passkey'leri yalnızca bu yolla verir
  const canTransfer = Platform.OS === 'android' && !!OpAutofill?.importCredentials;
  const doTransfer = async () => {
    try {
      const json = await OpAutofill?.importCredentials?.();
      if (!json) return; // kullanıcı vazgeçti
      await addImported(parseImportText(json));
    } catch (e) {
      if ((e as Error).name === 'BioCancelledError') return;
      const code = (e as { code?: string }).code;
      appAlert(t('error'), code === 'ERR_NO_EXPORTER' ? t('importNoExporter') : (e as Error).message);
    }
  };

  const active = s.vaults.find((v) => v.id === s.activeVaultId);
  const P = { violet: c.accent, blue: '#0A84FF', green: '#30D158', orange: '#FF9F0A', gray: '#8E8E93', red: '#FF453A', teal: '#40C8E0', indigo: '#5E5CE6' };

  return (
    <Screen edges={["top"]}>
      <LargeTitle title={t("settings")} />

      {/* Kasa özeti: Apple Kimliği kartı gibi */}
      <Pressable onPress={() => router.push('/vaults')} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
        <Group>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12 }}>
            <Logo size={56} />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
                {active && s.vaults.length > 1 ? <VaultDot index={active.index} size={9} /> : null}
                <Text numberOfLines={1} style={{ color: c.fg, fontSize: 20, fontWeight: '600' }}>{active?.name}</Text>
              </View>
              <Muted>{storageLabel(s.storage)} · {t('vaultsCount', s.entries.length)}</Muted>
              {s.vaults.length > 1 ? <Muted>{t('vaultsTitle')}: {s.vaults.length}</Muted> : null}
            </View>
            <View style={{ transform: [{ rotate: '-90deg' }] }}><IconChevronDown size={15} color={c.muted} strokeWidth={2.4} /></View>
          </View>
        </Group>
      </Pressable>

      <Group>
        <SwitchItem Icon={IconSearch} tint={P.indigo} label={t('settingsKeepVaultsTitle')} hint={t('settingsKeepVaultsDesc')} value={settings.keepVaultsUnlocked} onChange={(v) => updateSettings({ keepVaultsUnlocked: v })} />
        <SwitchItem Icon={IconGlobe} tint={P.blue} label={t('siteIcons')} hint={t('siteIconsDesc')} value={settings.siteIcons} onChange={(v) => updateSettings({ siteIcons: v })} />
        {s.storage.kind !== 'local' ? (
          <NavItem Icon={IconRefresh} tint={P.blue} label={s.syncing ? t('syncing') : t('sync')} hint={s.lastSyncError ? `${t('syncError')}: ${s.lastSyncError}` : undefined} chevron={false} onPress={s.sync} />
        ) : null}
      </Group>

      <Label>{t('security')}</Label>
      <Group>
        <NavItem Icon={IconKey} tint={P.blue} label={t('autofillTitle')} value={settings.autofill ? '✓' : undefined} onPress={() => router.push('/autofill')} />
        <NavItem Icon={IconInbox} tint={P.indigo} label={t('dupSuggestions')} value={String(sure.length + maybe.length)} onPress={() => router.push('/duplicates')} />
        <SwitchItem Icon={IconUser} tint={P.green} label={t('biometricUnlock')} hint={bioAvailable ? undefined : t('biometricUnavailable')} value={settings.biometric} onChange={toggleBio} />
        {Platform.OS === 'android' ? (
          <SwitchItem Icon={IconLock} tint={P.gray} label={t('lockFallbackTitle')} hint={t('lockFallbackDesc')} value={lockFb} onChange={(v) => void toggleLockFb(v)} />
        ) : null}
        <PickItem
          Icon={IconClock} tint={P.orange} label={t('autoLock')} cancel={t('cancel')}
          value={settings.autoLockMinutes} onChange={(v) => updateSettings({ autoLockMinutes: v })}
          options={[{ value: 0, label: t('immediately') }, { value: 1, label: `1 ${t('minutes')}` }, { value: 5, label: `5 ${t('minutes')}` }, { value: 15, label: `15 ${t('minutes')}` }]}
        />
        <PickItem
          Icon={IconCopy} tint={P.gray} label={t('clipboardClear')} cancel={t('cancel')}
          value={settings.clipboardClearSeconds} onChange={(v) => updateSettings({ clipboardClearSeconds: v })}
          options={[{ value: 15, label: `15 ${t('seconds')}` }, { value: 30, label: `30 ${t('seconds')}` }, { value: 90, label: `90 ${t('seconds')}` }, { value: 0, label: t('never') }]}
        />
        <NavItem Icon={IconKey} tint={P.violet} label={t('changeMaster')} onPress={() => router.push('/master')} />
        {s.storage.kind !== 'local' ? (
          <NavItem Icon={IconRefresh} tint={P.teal} label={t('linkTitle')} onPress={() => router.push('/link-device')} />
        ) : null}
      </Group>

      <Label>{t('appearance')}</Label>
      <Group>
        <PickItem
          Icon={IconSparkles} tint={P.blue} label={t('appearance')} cancel={t('cancel')}
          value={settings.theme} onChange={(v) => updateSettings({ theme: v })}
          options={[{ value: 'auto', label: t('themeAuto') }, { value: 'light', label: t('themeLight') }, { value: 'dark', label: t('themeDark') }]}
        />
        <NavItem Icon={IconGlobe} tint={P.indigo} label={t('language')} value={settings.lang === 'auto' ? t('langAuto') : LANGUAGES[settings.lang]?.label} onPress={() => router.push('/language')} />
      </Group>

      <Label>{t('importExport')}</Label>
      <Group>
        <NavItem Icon={IconInbox} tint={P.green} label={t('importFile')} onPress={doImport} />
        {canTransfer ? (
          <NavItem Icon={IconKey} tint={P.violet} label={t('importFromApp')} hint={t('importFromAppDesc')} onPress={() => void doTransfer()} />
        ) : null}
        <NavItem Icon={IconExternal} tint={P.blue} label={t('exportCsv')} onPress={() => doExport('csv')} />
        <NavItem Icon={IconNote} tint={P.teal} label={t('exportJson')} onPress={() => doExport('json')} />
        <NavItem Icon={IconTrash} tint={P.gray} label={t('trash')} value={String(s.trash.length)} onPress={() => router.push('/trash')} />
      </Group>

      <Group>
        <NavItem Icon={IconLock} tint={P.violet} label={t('lock')} chevron={false} onPress={s.lock} />
      </Group>

      <Label>{t('settingsDangerZone')}</Label>
      <Group>
        <NavItem Icon={IconTrash} tint={P.red} tone="danger" label={t('emptyVaultTitle')} onPress={() => router.push('/empty')} />
        <NavItem
          Icon={IconRefresh} tint={P.red} tone="danger" chevron={false} label={t('resetApp')}
          onPress={() =>
            appAlert(t('resetApp'), t('resetWarn'), [
              { text: t('cancel'), style: 'cancel' },
              { text: t('delete'), style: 'destructive', onPress: s.resetApp },
            ])
          }
        />
      </Group>
      <Label>{t('about')}</Label>
      <Group>
        <NavItem Icon={IconGlobe} tint={P.teal} label={t('website')} value="open-password.com" onPress={() => void Linking.openURL('https://www.open-password.com')} />
        <NavItem Icon={IconLock} tint={P.gray} label={t('privacyPolicy')} onPress={() => void Linking.openURL('https://www.open-password.com/privacy')} />
      </Group>
      <Muted style={{ textAlign: 'center', marginTop: 4 }}>Open Password {Constants.expoConfig?.version}</Muted>
    </Screen>
  );
}
