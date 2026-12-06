/** "GitHub ile giriş yap" ve cihaz bağlama kodu (kurulum ekranı). */
import React, { useEffect, useRef, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { readLinkCode } from '@core/link';
import { ensureVaultRepo, githubLoginAvailable, startDeviceFlow, waitForDeviceToken, type DeviceCode } from '@core/storage/github-auth';
import { Button, Card, ErrorText, Field, Label, Muted } from './kit';
import { IconArrowLeft } from './icons';
import { H } from './kit';
import { onScan } from '../lib/scanBus';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';

export interface GithubLoginResult { login: string; repo: string; branch: string; token: string }

export function GithubLogin({ repo, onDone }: { repo: string; onDone: (r: GithubLoginResult) => void }) {
  const t = useT();
  const { c } = useTheme();
  const [dc, setDc] = useState<DeviceCode | null>(null);
  const [done, setDone] = useState<GithubLoginResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  if (!githubLoginAvailable()) return null;

  const start = async () => {
    setErr(null);
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    try {
      const code = await startDeviceFlow();
      setDc(code);
      const token = await waitForDeviceToken(code, { signal: ac.signal });
      const r = await ensureVaultRepo(token, repo);
      const res = { login: r.login, repo: r.repo, branch: r.branch, token };
      setDone(res);
      onDone(res);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setErr((e as Error).message);
    } finally {
      setDc(null);
    }
  };

  const open = async () => {
    if (!dc) return;
    await Clipboard.setStringAsync(dc.userCode).catch(() => undefined);
    await Linking.openURL(dc.verificationUri);
  };

  return (
    <View style={{ gap: 8 }}>
      {dc ? (
        <>
          <Muted>{t('ghLoginCode')}</Muted>
          <Text selectable style={{ color: c.fg, fontSize: 26, fontWeight: '700', letterSpacing: 4, textAlign: 'center', fontVariant: ['tabular-nums'] }}>{dc.userCode}</Text>
          <Button variant="primary" title={t('ghLoginOpen')} onPress={() => void open()} />
          <Muted style={{ textAlign: 'center' }}>{t('ghLoginWaiting')}</Muted>
          <Button variant="ghost" small title={t('cancel')} onPress={() => { abort.current?.abort(); setDc(null); }} />
        </>
      ) : done ? (
        <Muted>{t('ghLoginDone', done.login)} · {done.repo}</Muted>
      ) : (
        <>
          <Button variant="primary" title={t('ghLoginButton')} onPress={() => void start()} />
          <Muted>{t('ghLoginHint')}</Muted>
        </>
      )}
      <ErrorText>{err}</ErrorText>
    </View>
  );
}

/** Kurulum → "Bağlantı kodum var": kodu tara/yapıştır, ana parolayla aç, aynı depoya bağlan. */
export function LinkSetup({ onBack }: { onBack: () => void }) {
  const t = useT();
  const s = useSession();
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => onScan((v) => setCode(v)), []);

  const submit = async () => {
    setErr(null);
    setBusy(true);
    try {
      const p = await readLinkCode(code, pw);
      if (p.name) await s.renameVault(s.activeVaultId, p.name).catch(() => undefined);
      await s.setup(pw, p.storage);
    } catch (e) {
      const n = (e as Error).name;
      setErr(n === 'WrongPasswordError' ? t('wrongPassword') : n === 'InvalidLinkCodeError' ? t('linkInvalid') : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
        <Button small variant="ghost" icon={(col) => <IconArrowLeft size={18} color={col} />} onPress={onBack} />
        <View style={{ flex: 1 }}>
          <H size={20}>{t('linkHaveCode')}</H>
          <Muted>{t('linkSetupSub')}</Muted>
        </View>
      </View>
      <Label>{t('linkCodeLabel')}</Label>
      <Card>
        <Button variant="secondary" title={t('linkScan')} onPress={() => router.push({ pathname: '/scan', params: { kind: 'link' } })} />
        <Field multiline mono placeholder="opw-link:1.…" value={code} onChangeText={setCode} style={{ minHeight: 96 }} />
        <Muted>{t('linkCodeHint')}</Muted>
      </Card>
      <Label>{t('masterPassword')}</Label>
      <Card>
        <Field placeholder={t('masterPassword')} secure value={pw} onChangeText={setPw} />
      </Card>
      <ErrorText>{err}</ErrorText>
      <Button variant="primary" title={busy ? t('deriving') : t('continue')} loading={busy} disabled={!code || !pw} onPress={() => void submit()} />
    </>
  );
}
