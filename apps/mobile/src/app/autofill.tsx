import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, Text, View } from 'react-native';
import { Button, ErrorText, Group, Muted, Screen } from '../ui/kit';
import { SwitchItem } from '../ui/SettingsRow';
import { IconKey } from '../ui/icons';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { autofillStatus, disableAutofill, enableAutofill, openAutofillSettings } from '../lib/autofill';
import type { AutofillStatus } from '../../modules/op-autofill';

/** Ayarlar → Otomatik doldurma: aç/kapat, sistemde seçili mi, nasıl etkinleştirilir. */
export default function AutofillSettings() {
  const t = useT();
  const { c } = useTheme();
  const { settings, updateSettings } = useSession();
  const [st, setSt] = useState<AutofillStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const refresh = useCallback(() => void autofillStatus().then(setSt).catch(() => undefined), []);
  useEffect(() => {
    refresh();
    // Sistem ayarlarından dönünce durumu yenile
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  const toggle = async (on: boolean) => {
    setErr(null);
    try {
      if (on) await enableAutofill();
      else await disableAutofill();
      await updateSettings({ autofill: on });
      refresh();
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  if (st && !st.supported) {
    return (
      <Screen>
        <Group>
          <Muted style={{ paddingVertical: 12 }}>{Platform.OS === 'android' && Number(Platform.Version) < 31 ? t('autofillNeedsAndroid12') : t('autofillUnavailable')}</Muted>
        </Group>
      </Screen>
    );
  }

  const systemOn = !!st?.enabled;
  return (
    <Screen>
      <Group>
        <SwitchItem Icon={IconKey} tint={c.accent} label={t('autofillUse')} value={settings.autofill} onChange={toggle} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46 }}>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: systemOn ? c.ok : c.warn }} />
          <Text style={{ color: c.fg, fontSize: 15, flex: 1 }}>{systemOn ? t('autofillSystemOn') : t('autofillSystemOff')}</Text>
        </View>
      </Group>

      {!systemOn ? (
        <>
          <Muted style={{ marginHorizontal: 18 }}>{Platform.OS === 'ios' ? t('autofillStepsIos') : t('autofillStepsAndroid')}</Muted>
          <Button variant={settings.autofill ? 'primary' : 'secondary'} title={t('autofillOpenSettings')} onPress={() => void openAutofillSettings()} />
        </>
      ) : null}

      <ErrorText>{err}</ErrorText>
      <Muted style={{ marginHorizontal: 18 }}>{t('autofillSecurity')}</Muted>
    </Screen>
  );
}
