/**
 * iOS 26 Credential Exchange alıcısı: Apple Passwords, Bitwarden, 1Password, Dashlane gibi bir uygulama
 * "Verileri başka bir uygulamaya aktar" ile Open Password'ü seçince sistem uygulamayı açar.
 * Yerel modül veriyi FIDO CXF JSON'u olarak verir; çekirdek onu (passkey'ler dahil) kayıtlara çevirir.
 * Kasa kilitliyse aktarım bekletilir ve kilit açılınca alınır.
 */
import { useCallback, useEffect, useRef } from 'react';
import { parseImportText } from '@core/transfer';
import { OpAutofill } from '../../../modules/op-autofill';
import { useSession } from '../session';
import { useT } from '../i18n';
import { appAlert } from '../../ui/AppAlert';

export function CredentialExchangeImport() {
  const s = useSession();
  const t = useT();
  const busy = useRef(false);
  const unlocked = s.status === 'unlocked';
  const add = s.add;

  const run = useCallback(async () => {
    if (!unlocked || busy.current || !OpAutofill?.hasCredentialExchange?.()) return;
    busy.current = true;
    try {
      const json = await OpAutofill.takeCredentialExchange?.();
      if (!json) return;
      const items = parseImportText(json);
      for (const it of items) await add(it);
      const passkeys = items.reduce((n, i) => n + (i.passkeys?.length ?? 0), 0);
      appAlert(t('importExport'), `${items.length} ${t('imported')}${passkeys ? ` · ${passkeys} passkey` : ''}`);
    } catch (e) {
      appAlert(t('error'), (e as Error).message);
    } finally {
      busy.current = false;
    }
  }, [unlocked, add, t]);

  useEffect(() => {
    void run();
    const sub = OpAutofill?.addListener?.('onCredentialExchange', () => void run());
    return () => sub?.remove();
  }, [run]);

  return null;
}
