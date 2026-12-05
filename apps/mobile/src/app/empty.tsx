import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, ErrorText, Field, Group, Muted, Screen, VaultDot, tap } from '../ui/kit';
import { useSession } from '../lib/session';
import { useT } from '../lib/i18n';
import { useTheme } from '../lib/theme';

/** Her adımın "İleri" düğmesi bu kadar saniye sonra açılır (eklentiyle aynı). */
const WAIT_SECONDS = 10;

function useCountdown(key: unknown): number {
  const [left, setLeft] = useState(WAIT_SECONDS);
  useEffect(() => {
    setLeft(WAIT_SECONDS);
    const id = setInterval(() => setLeft((s) => (s <= 1 ? (clearInterval(id), 0) : s - 1)), 1000);
    return () => clearInterval(id);
  }, [key]);
  return left;
}

/**
 * Kasayı boşaltma sihirbazı (3 adım): 1) uyarı ve kasa seçimi · 2) kasa adını yazarak onay ·
 * 3) ana parola ile son onay. Her adımda ilerleme düğmesi 10 sn sonra açılır.
 */
export default function EmptyVaultWizard() {
  const t = useT();
  const { c } = useTheme();
  const s = useSession();
  const openVaults = s.vaults.filter((v) => v.open);
  const [step, setStep] = useState(0);
  const [vaultId, setVaultId] = useState(openVaults.some((v) => v.id === s.activeVaultId) ? s.activeVaultId : (openVaults[0]?.id ?? s.activeVaultId));
  const [typed, setTyped] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const left = useCountdown(step);
  const vault = s.vaults.find((v) => v.id === vaultId);
  if (!vault) return null;

  const steps = [t('emptyStepWarn'), t('emptyStepName'), t('emptyStepPassword')];
  const wait = (label: string) => (left > 0 ? `${label} (${left})` : label);

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      await s.emptyVault(vaultId, typed, pw);
      router.back();
    } catch (e) {
      setErr((e as Error).name === 'WrongPasswordError' ? t('wrongPassword') : (e as Error).message);
      setPw('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {steps.map((label, i) => (
          <View key={label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: i <= step ? c.dangerSoft : c.fieldBg }}>
              <Text style={{ color: i <= step ? c.danger : c.muted, fontSize: 12, fontWeight: '600' }}>{i + 1}</Text>
            </View>
            <Text style={{ color: i === step ? c.danger : c.muted, fontSize: 13 }}>{label}</Text>
          </View>
        ))}
      </View>

      <Text style={{ color: c.danger, fontSize: 24, fontWeight: '700' }}>{t('emptyVaultTitle')}</Text>

      {step === 0 ? (
        <>
          <Group>
            {openVaults.map((v) => (
              <Pressable key={v.id} onPress={() => { tap(); setVaultId(v.id); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46 }}>
                <VaultDot index={v.index} size={10} />
                <Text style={{ flex: 1, color: c.fg, fontSize: 16, fontWeight: v.id === vaultId ? '600' : '400' }}>{v.name}</Text>
                <Muted>{t('vaultsCount', v.count ?? 0)}</Muted>
                {v.id === vaultId ? <Text style={{ color: c.danger, fontSize: 16 }}>✓</Text> : null}
              </Pressable>
            ))}
          </Group>
          <View style={{ gap: 8, paddingHorizontal: 6 }}>
            {[t('emptyWarn1'), t('emptyWarn2'), t('emptyWarn3')].map((w) => (
              <View key={w} style={{ flexDirection: 'row', gap: 8 }}>
                <Text style={{ color: c.muted }}>•</Text>
                <Text style={{ flex: 1, color: c.muted, fontSize: 14, lineHeight: 20 }}>{w}</Text>
              </View>
            ))}
          </View>
          <Button variant="danger" title={wait(t('emptyNext'))} disabled={left > 0} onPress={() => setStep(1)} />
        </>
      ) : null}

      {step === 1 ? (
        <>
          <Muted>{t('emptyTypeName', vault.name)}</Muted>
          <Field value={typed} onChangeText={setTyped} placeholder={vault.name} autoFocus />
          <Button variant="danger" title={wait(t('emptyNext'))} disabled={left > 0 || typed.trim() !== vault.name} onPress={() => setStep(2)} />
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Muted>{t('emptyEnterPassword', vault.name)}</Muted>
          <Field value={pw} onChangeText={setPw} secure placeholder={t('masterPassword')} autoFocus />
          <ErrorText>{err}</ErrorText>
          <Button variant="danger" title={busy ? t('deriving') : wait(t('emptyConfirm'))} loading={busy} disabled={left > 0 || !pw} onPress={run} />
        </>
      ) : null}

      <Button variant="ghost" title={t('cancel')} onPress={() => (step > 0 ? setStep(step - 1) : router.back())} />
    </Screen>
  );
}
