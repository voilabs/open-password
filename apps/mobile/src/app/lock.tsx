import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, View } from 'react-native';
import { storageLabel } from '@core/storage';
import { Button, Card, Chips, ErrorText, Field, H, Logo, Muted, Pill } from '../ui/kit';
import { IconLogin } from '../ui/icons';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';
import { SafeAreaView } from 'react-native-safe-area-context';

export default function Lock() {
  const t = useT();
  const { c } = useTheme();
  const { unlock, unlockBiometric, settings, storage, vaults, activeVaultId, switchVault } = useSession();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const bio = () => unlockBiometric(t('unlock'));
  useEffect(() => {
    if (settings.biometric) void bio();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    if (!pw) return;
    setErr(null);
    setBusy(true);
    try {
      await unlock(pw);
    } catch (e) {
      setErr((e as Error).name === 'WrongPasswordError' ? t('wrongPassword') : (e as Error).message);
    } finally {
      setBusy(false);
      setPw('');
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'center', padding: 20 }}>
        <Card style={{ padding: 28, gap: 14 }}>
        <View style={{ alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Logo size={64} />
          <H>{t('vaultLocked')}</H>
          <Muted>{vaults.length > 1 ? `${vaults.find((v) => v.id === activeVaultId)?.name} · ` : ''}{storageLabel(storage)}</Muted>
        </View>
        {vaults.length > 1 ? (
          <Chips value={activeVaultId} onChange={(id) => { setErr(null); void switchVault(id); }} options={vaults.map((v) => ({ value: v.id, label: v.name }))} />
        ) : null}
        <Field placeholder={t('masterPassword')} secure autoFocus value={pw} onChangeText={setPw} onSubmitEditing={submit} returnKeyType="go" />
        <ErrorText>{err}</ErrorText>
        <Button variant="primary" icon={(col) => <IconLogin size={16} color={col} />} title={busy ? t('deriving') : t('unlock')} loading={busy} onPress={submit} disabled={!pw} />
        {settings.biometric ? <Pill title={t('unlockBio')} onPress={bio} /> : null}
        </Card>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
