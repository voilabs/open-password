import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { storageLabel } from '@core/storage';
import { Button, ErrorText, H, Logo, Muted, Pill, Screen } from '../ui/kit';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';

/** A vault that was just connected and has not come down yet: says so instead of showing an empty vault. */
export default function FirstSync() {
  const t = useT();
  const { c } = useTheme();
  const { syncing, lastSyncError, storage, sync, skipFirstSync } = useSession();
  // The sync starts together with the vault opening, so once it is over it has failed
  const failed = !syncing;
  return (
    <Screen scroll={false} edges={['top', 'bottom']}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10, padding: 12 }} accessibilityLiveRegion="polite">
        <Logo size={64} />
        <H size={24}>{failed ? t('firstSyncFailed') : t('firstSyncTitle')}</H>
        <Muted style={{ textAlign: 'center' }}>{storageLabel(storage)}</Muted>
        {failed ? (
          <View style={{ alignSelf: 'stretch', gap: 10, marginTop: 12 }}>
            <ErrorText>{lastSyncError?.split('\n')[0]}</ErrorText>
            <Button variant="primary" title={t('sync')} onPress={() => void sync()} />
            <Pill title={t('firstSyncSkip')} onPress={skipFirstSync} />
          </View>
        ) : (
          <>
            <Muted style={{ textAlign: 'center', fontSize: 15, lineHeight: 21 }}>{t('firstSyncDesc')}</Muted>
            <ActivityIndicator color={c.accent} style={{ marginTop: 14 }} />
          </>
        )}
      </View>
    </Screen>
  );
}
