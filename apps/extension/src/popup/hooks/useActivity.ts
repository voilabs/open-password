import { useEffect } from 'react';
import { send } from '../../shared/messages';

/** Popup'taki etkileşimlerde otomatik kilit sayacını sıfırlar (en fazla 15 sn'de bir). */
export function useActivity(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    let last = 0;
    const ping = (): void => {
      const now = Date.now();
      if (now - last < 15_000) return;
      last = now;
      void send('activity', {}).catch(() => undefined);
    };
    ping();
    const events = ['pointerdown', 'keydown'] as const;
    events.forEach((e) => window.addEventListener(e, ping, { passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, ping));
  }, [enabled]);
}
