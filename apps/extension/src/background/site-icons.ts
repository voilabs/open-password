/*
 * Saves each entry's site icon into the vault so the desktop and phone apps can show it too.
 * The icon comes from Chrome's own favicon cache (`favicon` permission): no request goes to the
 * site or to a third-party icon service. Sites Chrome has not seen yet give its generic globe,
 * which is skipped; they get an icon after the next visit.
 */
import { isEntryIcon } from '@core/site-icon';
import type { Vault } from '@core/vault';

/** a few at a time: each one is a vault write and a sync upload */
const PER_RUN = 40;

const cacheUrl = (pageUrl: string): string => {
  const u = /^https?:\/\//i.test(pageUrl) ? pageUrl : `https://${pageUrl}`;
  return `${chrome.runtime.getURL('/_favicon/')}?pageUrl=${encodeURIComponent(u)}&size=32`;
};

async function asDataUrl(url: string): Promise<string | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const type = (res.headers.get('content-type') ?? 'image/png').split(';')[0]!.trim();
    return `data:${type};base64,${btoa(bin)}`;
  } catch {
    return null;
  }
}

let generic: Promise<string | null> | null = null;
/** what Chrome returns for a site it has no icon for */
const genericIcon = (): Promise<string | null> => (generic ??= asDataUrl(cacheUrl('https://open-password-no-icon.invalid/')));

let running = false;

/** Adds icons to entries that have an address but no icon yet. */
export async function captureSiteIcons(vault: Vault): Promise<void> {
  if (running || typeof chrome === 'undefined' || !chrome.runtime?.getURL) return;
  running = true;
  try {
    const globe = await genericIcon();
    let done = 0;
    for (const e of vault.list()) {
      if (done >= PER_RUN) break;
      const url = e.urls[0];
      if (e.icon || !url || !/^(https?:\/\/)?[^/\s]+\.[^/\s]+/i.test(url)) continue;
      const icon = await asDataUrl(cacheUrl(url));
      if (!icon || icon === globe || !isEntryIcon(icon)) continue;
      try {
        await vault.setIcon(e.id, icon);
        done++;
      } catch {
        return; // locked meanwhile
      }
    }
  } finally {
    running = false;
  }
}
