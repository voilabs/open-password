import React, { useState } from 'react';
import { View } from 'react-native';
import type { StorageKind } from '@core/types';
import { passwordStrength } from '@core/generator';
import { Button, Card, ErrorText, Field, H, Label, Logo, Muted, Screen, StrengthBar } from '../ui/kit';
import { IconArrowLeft } from '../ui/icons';
import { KINDS, KindPicker, useStorageFields } from '../ui/StorageForm';
import { LinkSetup } from '../ui/DeviceLink';
import { useSession } from '../lib/session';
import { DEFAULT_VAULT_ID } from '../lib/settings';
import { useT } from '../lib/i18n';

/** 1. adım: kasa türü · 2. adım: bağlantı bilgileri + ana parola */
function Details({ kind, onBack }: { kind: StorageKind; onBack: () => void }) {
  const t = useT();
  const { setup } = useSession();
  const storage = useStorageFields(kind);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const strength = passwordStrength(pw);
  const meta = KINDS.find((k) => k.kind === kind)!;

  const submit = async () => {
    setErr(null);
    if (pw.length < 8) return setErr(t('pwTooShort'));
    // Uzak depodaki mevcut kasaya bağlanırken tekrar alanı gerekmez
    if (kind === 'local' && pw !== pw2) return setErr(t('pwMismatch'));
    setBusy(true);
    try {
      await setup(pw, storage.config());
    } catch (e) {
      setErr((e as Error).name === 'WrongPasswordError' ? t('wrongPassword') : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
        <Button small variant="ghost" icon={(col) => <IconArrowLeft size={18} color={col} />} onPress={onBack} />
        <View style={{ flex: 1 }}>
          <H size={20}>{t(meta.title)}</H>
          <Muted>{t(meta.desc)}</Muted>
        </View>
      </View>

      {storage.fields ? (
        <>
          <Label>{t('connection')}</Label>
          <Card>{storage.fields}</Card>
        </>
      ) : null}

      <Label>{t('masterPassword')}</Label>
      <Card>
        <Field placeholder={t('masterPassword')} secure value={pw} onChangeText={setPw} />
        {pw ? <StrengthBar score={strength.score} /> : null}
        {kind === 'local' ? <Field placeholder={t('confirmPassword')} secure value={pw2} onChangeText={setPw2} /> : <Muted>{t('remoteHint')}</Muted>}
        <Muted>{t('setupHint')}</Muted>
      </Card>

      <ErrorText>{err}</ErrorText>
      <Button
        variant="primary"
        title={busy ? t('deriving') : kind === 'local' ? t('createVault') : t('continue')}
        loading={busy}
        onPress={submit}
      />
    </>
  );
}

export default function Setup() {
  const t = useT();
  const s = useSession();
  const [kind, setKind] = useState<StorageKind | null>(null);
  const [linking, setLinking] = useState(false);
  const back = s.vaults.find((v) => v.id !== s.activeVaultId && v.initialized);
  const current = s.vaults.find((v) => v.id === s.activeVaultId);
  return (
    <Screen edges={['top', 'bottom']}>
      {linking ? (
        <LinkSetup onBack={() => setLinking(false)} />
      ) : kind === null ? (
        <>
          <View style={{ alignItems: 'center', gap: 8, marginTop: 28, marginBottom: 12 }}>
            <Logo size={68} />
            <H size={24}>{t('appName')}</H>
            <Muted style={{ textAlign: 'center' }}>{t('tagline')}</Muted>
          </View>
          {back && current ? <H size={18}>{current.name}</H> : null}
          <Label>{t('whereStore')}</Label>
          <KindPicker onPick={setKind} />
          <Button variant="secondary" title={t('linkHaveCode')} onPress={() => setLinking(true)} />
          {back ? (
            <Button
              variant="ghost"
              title={t('vaultsCancelAdd')}
              onPress={() => (s.activeVaultId === DEFAULT_VAULT_ID ? s.switchVault(back.id) : s.removeVault(s.activeVaultId))}
            />
          ) : null}
        </>
      ) : (
        <Details key={kind} kind={kind} onBack={() => setKind(null)} />
      )}
    </Screen>
  );
}
