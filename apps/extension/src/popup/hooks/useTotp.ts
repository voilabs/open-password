import { useEffect, useState } from 'react';
import { subscribeTotp, type TotpCode } from '@core/totp';
import type { TotpConfig } from '@core/types';

/** Her saniye güncellenen canlı TOTP kodu. */
export function useTotp(cfg: TotpConfig | undefined): TotpCode | null {
  const [code, setCode] = useState<TotpCode | null>(null);
  useEffect(() => {
    if (!cfg) {
      setCode(null);
      return;
    }
    try {
      return subscribeTotp(cfg, setCode);
    } catch {
      setCode(null);
      return;
    }
  }, [cfg]);
  return code;
}
