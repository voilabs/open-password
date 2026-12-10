import logoUrl from './logo.png';
import { useEffect, useState } from 'react';
import { isEntryIcon } from '@core/site-icon';

/** Open Password logosu ve kayıt avatarları. */

/** Kasaya sabit renk (sıra numarasına göre); popup, ayarlar ve kartlarda aynı. */
// Masaüstü uygulamasıyla aynı kasa renkleri (v0–v5)
const VAULT_DOTS = ['bg-accent', 'bg-[#00884b]', 'bg-[#d28500]', 'bg-[#1f6fd1]', 'bg-[#c21725]', 'bg-[#6d8a2a]'];
export const vaultDot = (index: number): string => VAULT_DOTS[Math.max(0, index) % VAULT_DOTS.length]!;

export function Logo({ size = 32 }: { size?: number }): JSX.Element {
  return <img src={logoUrl} width={size} height={size} alt="Open Password" draggable={false} className="shrink-0 select-none" />;
}


/**
 * Chrome'un yerel favicon önbelleği (`favicon` izni). Ağ isteği YAPMAZ:
 * hangi sitelerin kayıtlı olduğu üçüncü bir servise (ör. Google S2) sızmaz.
 */
export function faviconUrl(pageUrl: string, size = 64): string | null {
  if (typeof chrome === 'undefined' || !chrome.runtime?.getURL) return null;
  const u = /^https?:\/\//.test(pageUrl) ? pageUrl : `https://${pageUrl}`;
  // v: "Favicon'ları güncelle" sayacı; resim önbelleğini atlatır
  return `${chrome.runtime.getURL('/_favicon/')}?pageUrl=${encodeURIComponent(u)}&size=${size}${faviconRev ? `&v=${faviconRev}` : ''}`;
}

export const FAVICON_REV_KEY = 'cfg:faviconRev';
let faviconRev = 0;
const revListeners = new Set<(rev: number) => void>();
try {
  void chrome.storage?.local?.get(FAVICON_REV_KEY).then((r) => {
    faviconRev = (r?.[FAVICON_REV_KEY] as number | undefined) ?? 0;
  });
  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'local' || !(FAVICON_REV_KEY in changes)) return;
    faviconRev = (changes[FAVICON_REV_KEY]!.newValue as number | undefined) ?? 0;
    for (const l of revListeners) l(faviconRev);
  });
} catch {
  /* yoksay */
}

/** Tüm favicon'ları yeniden yükletir (açık popup ve ayarlar sayfaları dahil). */
export async function refreshFavicons(): Promise<void> {
  await chrome.storage.local.set({ [FAVICON_REV_KEY]: Date.now() });
}

let faviconsEnabled = true;
try {
  void chrome.storage?.local?.get('cfg:prefs').then((r) => {
    const p = r?.['cfg:prefs'] as { showFavicons?: boolean } | undefined;
    if (p?.showFavicons !== undefined) faviconsEnabled = p.showFavicons;
  });
} catch {
  /* yoksay */
}

/** Site favicon'u; yüklenemezse harf avatarına düşer. */
export function Avatar({
  name,
  url,
  icon,
  size = 36,
  circle = false,
}: {
  name: string;
  url?: string | undefined;
  /** icon saved in the entry (by this extension or the desktop / phone app); used before Chrome's cache */
  icon?: string | undefined;
  size?: number;
  circle?: boolean;
}): JSX.Element {
  const shape = circle || true ? "rounded-full" : "rounded-xl";
  const [failed, setFailed] = useState(false);
  const [showFavicon, setShowFavicon] = useState(faviconsEnabled);
  const [rev, setRev] = useState(faviconRev);

  useEffect(() => {
    const l = (r: number): void => {
      setFailed(false);
      setRev(r);
    };
    revListeners.add(l);
    return () => void revListeners.delete(l);
  }, []);

  useEffect(() => {
    try {
      void chrome.storage?.local?.get('cfg:prefs').then((r) => {
        const p = r?.['cfg:prefs'] as { showFavicons?: boolean } | undefined;
        if (p?.showFavicons !== undefined) {
          faviconsEnabled = p.showFavicons;
          setShowFavicon(p.showFavicons);
        }
      });
    } catch {
      /* yoksay */
    }
  }, []);

  const src = showFavicon && !failed ? (isEntryIcon(icon) ? icon : url ? faviconUrl(url, size > 32 ? 64 : 32) : null) : null;
  void rev; // sayaç değişince yeniden çiz
  if (src) {
    return (
      <div
        className={`grid shrink-0 place-items-center bg-[#fafafc] ${shape}`}
        style={{ width: size, height: size }}
      >
        <img
          src={src}
          alt=""
          width={Math.round(size * 0.6)}
          height={Math.round(size * 0.6)}
          onError={() => setFailed(true)}
          draggable={false}
        />
      </div>
    );
  }
  const label = name.trim().replace(/^www\./, '');
  return (
    <div
      className={`grid shrink-0 place-items-center bg-surface font-display text-fg ${shape}`}
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {(label[0] ?? '?').toUpperCase()}
    </div>
  );
}
