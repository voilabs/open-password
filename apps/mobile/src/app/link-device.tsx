/** Ayarlar → Yeni cihaz bağla: ana parola → başka cihazda yapıştırılacak/paylaşılacak bağlantı kodu. */
import React, { useState } from 'react';
import { Share, Text } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Button, Card, ErrorText, Field, Muted, Screen } from '../ui/kit';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';

export default function LinkDevice() {
  const t = useT();
  const { c } = useTheme();
  const { createLinkCode } = useSession();
  const [pw, setPw] = useState('');
  const [code, setCode] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const show = async () => {
    setErr(null);
    setBusy(true);
    try {
      setCode(await createLinkCode(pw));
      setPw('');
    } catch (e) {
      setErr((e as Error).name === 'WrongPasswordError' ? t('wrongPassword') : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <Muted>{t('linkDesc')}</Muted>
      {code ? (
        <>
          <Card>
            <Text selectable style={{ color: c.fg, fontSize: 12, fontFamily: 'monospace' }}>{code}</Text>
          </Card>
          <Muted>{t('linkShownHintMobile')}</Muted>
          <Button
            variant="primary"
            title={copied ? t('copied') : t('linkCopy')}
            onPress={() => void Clipboard.setStringAsync(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}
          />
          <Button variant="secondary" title={t('linkShare')} onPress={() => void Share.share({ message: code })} />
          <Button variant="ghost" title={t('linkHide')} onPress={() => setCode('')} />
        </>
      ) : (
        <>
          <Card>
            <Field placeholder={t('masterPassword')} secure value={pw} onChangeText={setPw} />
          </Card>
          <ErrorText>{err}</ErrorText>
          <Button variant="primary" title={busy ? t('deriving') : t('linkShow')} loading={busy} disabled={!pw} onPress={() => void show()} />
        </>
      )}
    </Screen>
  );
}
