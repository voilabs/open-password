/**
 * Sistem autofill'i (iOS AutoFill uzantısı / Android AutofillService) ile eşitleme.
 * Açık kasaların kayıtları değiştikçe şifreli anlık görüntü (format.ts) yerel depoya yazılır.
 * Yazmak yalnızca açık anahtar ister → biyometri istemi çıkmaz. Kilitli kasaların dosyalarına dokunulmaz.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { OpAutofill, type AutofillStatus } from '../../../modules/op-autofill';
import { useSession } from '../session';
import { buildSnapshot } from './format';
import { getLockFallback } from '../bioKeys';

const PUB = 'op-af-pub';
/** Site ikonlarını yalnızca iOS listesi gösterir; Android dosyası boşuna büyümesin. */
const ICONS = Platform.OS === 'ios';

export const autofillAvailable = (): boolean => !!OpAutofill && OpAutofill.isSupported();

export async function autofillStatus(): Promise<AutofillStatus> {
  if (!OpAutofill) return { supported: false, enabled: false, hasKey: false };
  return OpAutofill.getStatus();
}

/** Anahtar çiftini üretir (yoksa) ve açık anahtarı saklar. */
export async function enableAutofill(): Promise<void> {
  if (!OpAutofill) throw new Error('Autofill bu derlemede yok (Expo Go).');
  const pub = await OpAutofill.ensureKey();
  await AsyncStorage.setItem(PUB, pub);
}

/** Anahtar, şifreli dosyalar ve sistem kimlik listesi silinir. */
export async function disableAutofill(): Promise<void> {
  await AsyncStorage.removeItem(PUB);
  await OpAutofill?.reset();
}

export async function forgetAutofillVault(vaultId: string): Promise<void> {
  await OpAutofill?.removeVault(vaultId).catch(() => undefined);
}

export function openAutofillSettings(): Promise<boolean> {
  return OpAutofill?.openSettings() ?? Promise.resolve(false);
}

/**
 * Kök layout'ta bir kez render edilir: açık kasaların kayıtları değişince (1 sn gecikmeyle)
 * her kasa için şifreli anlık görüntüyü yazar.
 */
export function AutofillSync() {
  const { settings, vaults, entries, vaultOf } = useSession();
  const last = useRef(new Map<string, string>());

  // Ekran kilidi tercihini her açılışta yerel tarafla eşitle (tercih başka bir sürümde değiştiyse)
  useEffect(() => {
    if (!OpAutofill) return;
    void getLockFallback().then((on) => OpAutofill!.setLockFallback(on)).catch(() => undefined);
  }, []);

  // Yerel anahtar yeniden üretildiyse (ör. eski sürüm anahtarı) yeni açık anahtarla her kasayı baştan yaz
  useEffect(() => {
    if (!settings.autofill || !OpAutofill) return;
    void (async () => {
      const pub = await OpAutofill!.ensureKey();
      if (pub !== (await AsyncStorage.getItem(PUB))) {
        await AsyncStorage.setItem(PUB, pub);
        last.current.clear();
      }
    })().catch(() => undefined);
  }, [settings.autofill]);

  useEffect(() => {
    if (!settings.autofill || !OpAutofill) return;
    const timer = setTimeout(async () => {
      const pub = await AsyncStorage.getItem(PUB);
      if (!pub) return;
      for (const v of vaults.filter((x) => x.open)) {
        const list = entries.filter((e) => vaultOf(e.id) === v.id);
        // Değişmeyen kasayı yeniden yazma (her yazım yeni ECDH demek)
        const sig = `${v.name}|${list.map((e) => `${e.id}:${e.updatedAt}:${ICONS ? (e.icon?.length ?? 0) : ''}`).join(',')}`;
        if (last.current.get(v.id) === sig) continue;
        try {
          await OpAutofill!.writeVault(v.id, JSON.stringify(buildSnapshot(v.id, v.name, ICONS ? list : list.map(({ icon: _i, ...e }) => e), pub)));
          last.current.set(v.id, sig);
        } catch {
          // bir sonraki değişiklikte tekrar denenir
        }
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [settings.autofill, vaults, entries, vaultOf]);

  return null;
}
