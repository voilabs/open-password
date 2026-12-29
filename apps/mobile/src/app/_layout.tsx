import React, { useEffect, useMemo } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '../lib/session';
import { DARK, LIGHT, ThemeCtx } from '../lib/theme';
import { useT } from '../lib/i18n';
import { I18nSync } from '../i18n';
import { ActionSheetHost } from '../ui/ActionSheet';
import { AlertHost } from '../ui/AppAlert';
import { AutofillSync } from '../lib/autofill';
import { CredentialExchangeImport } from '../lib/autofill/exchange';
import { AppHeader } from '../ui/AppHeader';

function Themed() {
  const { settings, status, firstSync } = useSession();
  const sys = useColorScheme();
  const t = useT();
  const dark = settings.theme === 'dark' || (settings.theme === 'auto' && sys === 'dark');
  const theme = useMemo(() => ({ c: dark ? DARK : LIGHT, dark }), [dark]);
  const c = theme.c;
  const connecting = status === 'unlocked' && firstSync;
  const unlocked = status === 'unlocked' && !firstSync;
  // Uygulama teması yerel bileşenlere de uygulanır (sekme çubuğu, başlıklar, uyarılar, klavye):
  // aksi halde sistem koyuyken açık temada sekme çubuğu koyu kalıyordu.
  useEffect(() => {
    Appearance.setColorScheme(settings.theme === 'auto' ? 'unspecified' : settings.theme);
  }, [settings.theme]);
  return (
    <ThemeCtx.Provider value={theme}>
      <I18nSync pref={settings.lang} />
      <AutofillSync />
      <CredentialExchangeImport />
      <StatusBar style={dark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: c.bg },
          headerTintColor: c.fg,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: c.bg },
          headerTitleStyle: { fontWeight: '700', color: c.fg },
          header: (p) => <AppHeader {...p} />,
          headerBackButtonDisplayMode: 'minimal', // geri düğmesinde "(tabs)" yazmasın, yalnızca ok
        }}
      >
        <Stack.Protected guard={status === 'setup'}>
          <Stack.Screen name="setup" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={status === 'locked'}>
          <Stack.Screen name="lock" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={connecting}>
          <Stack.Screen name="first-sync" options={{ headerShown: false }} />
        </Stack.Protected>
        <Stack.Protected guard={unlocked}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="entry/[id]" options={{ title: '' }} />
          <Stack.Screen name="entry/edit" options={{ presentation: 'modal', title: t('editEntry') }} />
          <Stack.Screen name="master" options={{ title: t('changeMaster') }} />
          <Stack.Screen name="link-device" options={{ title: t('linkTitle') }} />
          <Stack.Screen name="trash" options={{ title: t('trash') }} />
          <Stack.Screen name="duplicates" options={{ title: t('dupSuggestions') }} />
          <Stack.Screen name="vaults" options={{ title: t('vaultsTitle') }} />
          <Stack.Screen name="empty" options={{ presentation: 'modal', title: t('emptyVaultTitle') }} />
          <Stack.Screen name="language" options={{ title: t('language') }} />
          <Stack.Screen name="autofill" options={{ title: t('autofillTitle') }} />
          <Stack.Screen name="unlock-vault" options={{ presentation: 'modal', title: t('unlock') }} />
        </Stack.Protected>
        {/* Also during setup: "I have a link code" scans one before there is a vault to unlock */}
        <Stack.Protected guard={unlocked || status === 'setup'}>
          <Stack.Screen name="scan" options={{ presentation: 'modal', title: t('scanQr') }} />
        </Stack.Protected>
        <Stack.Screen name="index" options={{ headerShown: false }} />
      </Stack>
      <ActionSheetHost />
      <AlertHost />
    </ThemeCtx.Provider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <Themed />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
