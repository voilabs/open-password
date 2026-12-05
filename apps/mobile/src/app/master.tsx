import React, { useState } from 'react';
import { Text } from 'react-native';
import { router } from 'expo-router';
import { Button as Pill, Card, ErrorText, Field, Screen } from '../ui/kit';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';

export default function MasterPassword() {
  const t = useT();
  const { c } = useTheme();
  const { changeMasterPassword } = useSession();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [next2, setNext2] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setErr(null);
    if (next.length < 8) return setErr(t('pwTooShort'));
    if (next !== next2) return setErr(t('pwMismatch'));
    setBusy(true);
    try {
      await changeMasterPassword(cur, next);
      router.back();
    } catch (e) {
      setErr((e as Error).name === 'WrongPasswordError' ? t('wrongPassword') : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Card>
        <Field placeholder={t('currentPassword')} secure value={cur} onChangeText={setCur} />
        <Field placeholder={t('newPassword')} secure value={next} onChangeText={setNext} />
        <Field placeholder={t('confirmPassword')} secure value={next2} onChangeText={setNext2} />
      </Card>
      <ErrorText>{err}</ErrorText>
      <Pill variant="primary" title={busy ? t('deriving') : t('save')} loading={busy} onPress={save} />
    </Screen>
  );
}
