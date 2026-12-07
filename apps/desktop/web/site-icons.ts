/* Downloads missing site icons from the sites themselves (see src/core/site-icon-fetch.ts) and
   keeps them in the vault. On by default; Settings can turn it off. */
import { bytesToBase64 } from '../../../src/core/crypto';
import { fillMissingIcons, type IconMisses } from '../../../src/core/site-icon-fetch';
import { isEntryIcon } from '../../../src/core/site-icon';
import type { Vault } from '../../../src/core/vault';
import { inTauri, nativeFetch } from './platform';

const PREF = 'op:pref:siteIcons';
export const siteIconsEnabled = (): boolean => localStorage.getItem(PREF) !== '0';
export const setSiteIconsEnabled = (on: boolean): void => localStorage.setItem(PREF, on ? '1' : '0');

const MISSES = 'op:siteIconMisses';
const misses: IconMisses = {
  async get(host) {
    return (JSON.parse(localStorage.getItem(MISSES) ?? '{}') as Record<string, number>)[host];
  },
  async set(host, at) {
    const all = JSON.parse(localStorage.getItem(MISSES) ?? '{}') as Record<string, number>;
    all[host] = at;
    localStorage.setItem(MISSES, JSON.stringify(all));
  },
};

/** Draws any image the webview can show (PNG, ICO, SVG, WebP…) onto a small canvas and returns a PNG. */
async function shrink(bytes: Uint8Array, type: string): Promise<string | null> {
  const img = new Image();
  img.decoding = 'async';
  img.src = `data:${type};base64,${bytesToBase64(bytes as Uint8Array<ArrayBuffer>)}`;
  await img.decode();
  for (const size of [48, 32]) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingQuality = 'high';
    const w = img.naturalWidth || size, h = img.naturalHeight || size;
    const scale = Math.min(size / w, size / h);
    ctx.drawImage(img, (size - w * scale) / 2, (size - h * scale) / 2, w * scale, h * scale);
    const url = canvas.toDataURL('image/png');
    if (isEntryIcon(url)) return url;
  }
  return null;
}

let running = false;

/** Fills in what is missing; resolves with the number of entries that got an icon. */
export async function fillSiteIcons(vault: Vault): Promise<number> {
  if (running || !inTauri || !siteIconsEnabled()) return 0;
  running = true;
  try {
    const fetchFn = await nativeFetch();
    if (!fetchFn) return 0;
    return await fillMissingIcons(vault, fetchFn as never, { shrink, misses });
  } catch {
    return 0;
  } finally {
    running = false;
  }
}

/** "Retry sites without an icon": forget the misses so the next run asks again. */
export const forgetIconMisses = (): void => localStorage.removeItem(MISSES);
