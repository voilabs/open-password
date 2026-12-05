import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { storageLabel } from '@core/storage';
import { Button, ErrorText, Field, Muted, Pill, Screen, vaultColor } from '../ui/kit';
import { IconLogin } from '../ui/icons';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';

/** Etkin kasayı değiştirmeden başka bir kasanın kilidini açar. */
export default function UnlockVault() {
  const t = useT();
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useSession();
  const v = s.vaults.find((x) => x.id === id);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!v) return null;

  const submit = async () => {
    if (!pw) return;
    setErr(null);
    setBusy(true);
    try {
      // "Tüm kasalarda ara" kapalıysa aynı anda tek kasa açık olur → o kasaya geç
      if (!s.settings.keepVaultsUnlocked) await s.switchVault(v.id);
      await s.unlock(pw, v.id);
      router.back();
    } catch (e) {
      setErr((e as Error).name === 'WrongPasswordError' ? t('wrongPassword') : (e as Error).message);
    } finally {
      setBusy(false);
      setPw('');
    }
  };

  const bio = async () => {
    if (await s.unlockBiometric(t('unlock'))) {
      if (s.vaults.find((x) => x.id === v.id)?.open) router.back();
    }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 8, paddingVertical: 12 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: vaultColor(c.accent, v.index), alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 30, fontWeight: '700' }}>{(v.name.trim()[0] ?? '?').toUpperCase()}</Text>
        </View>
        <Text style={{ color: c.fg, fontSize: 22, fontWeight: '700' }}>{v.name}</Text>
        <Muted>{storageLabel(v.storage)}</Muted>
      </View>
      <Field placeholder={t('masterPassword')} secure autoFocus value={pw} onChangeText={setPw} onSubmitEditing={submit} returnKeyType="go" />
      <ErrorText>{err}</ErrorText>
      <Button variant="primary" icon={(col) => <IconLogin size={16} color={col} />} title={busy ? t('deriving') : t('unlock')} loading={busy} disabled={!pw} onPress={submit} />
      {s.settings.biometric ? <Pill title={t('unlockBio')} onPress={bio} /> : null}
    </Screen>
  );
}
