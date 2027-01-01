/**
 * Downloads a missing site icon from the site itself, once, and keeps it encrypted in the entry so
 * no other device has to ask again. Nothing goes to a third-party icon service. Requests carry no
 * cookies and no referrer, use HTTPS only, and skip local and private addresses.
 */
import { bytesToBase64 } from './crypto';
import { isEntryIcon, siteHost } from './site-icon';
import type { UUID, VaultEntry } from './types';

export type IconFetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Turns downloaded image bytes into a small icon data URL (for example, a 32 px PNG), or null. */
export type IconShrink = (bytes: Uint8Array, type: string) => Promise<string | null>;

/** Remembers sites that had no usable icon, so they are not asked again for a while. */
export interface IconMisses {
  get(host: string): Promise<number | undefined>;
  set(host: string, at: number): Promise<void>;
}

const PAGE_LIMIT = 256 * 1024;
const IMAGE_LIMIT = 256 * 1024;
const TIMEOUT_MS = 8_000;
/** a site without a usable icon is asked again after this */
export const RETRY_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

/** Public internet names only: no localhost, LAN names, or IP addresses (a router's login page stays offline). */
export function isPublicHost(host: string): boolean {
  if (!host || !host.includes('.') || host.endsWith('.')) return false;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || host.startsWith('[')) return false;
  return !/(^|\.)(localhost|local|lan|home|internal|intranet|corp|test|invalid|example|onion)$/i.test(host);
}

function isPublicHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password && isPublicHost(parsed.hostname);
  } catch {
    return false;
  }
}

async function get(fetchFn: IconFetch, url: string, accept: string): Promise<Response | null> {
  // An icon link inside a web page can point anywhere. Never initiate a non-HTTPS
  // or obvious local/private request. Mobile's native transport policy additionally
  // blocks off-device cleartext redirects before they are made.
  if (!isPublicHttpsUrl(url)) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchFn(url, {
      method: 'GET',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'follow',
      cache: 'no-store',
      headers: { Accept: accept },
      signal: ctrl.signal,
    });
    // Do not use a response that ended on an insecure or private URL after a redirect.
    if (res.url && !isPublicHttpsUrl(res.url)) return null;
    return res.ok ? res : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function readCapped(res: Response, limit: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(res.headers.get('content-length') ?? 0);
  if (declared > limit) return null;
  const buf = new Uint8Array(await res.arrayBuffer());
  return buf.length > limit ? null : buf;
}

interface Candidate { url: string; size: number; svg: boolean }

/** `<link rel="icon">`-style tags in a page, best first. */
export function iconCandidates(html: string, base: string, preferLarge: boolean): string[] {
  const out: Candidate[] = [];
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const attr = (name: string): string | undefined => {
      const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
      return m ? (m[1] ?? m[2] ?? m[3] ?? '').trim() : undefined;
    };
    const rel = (attr('rel') ?? '').toLowerCase();
    const href = attr('href');
    if (!href || !/(^|\s)(icon|apple-touch-icon(-precomposed)?)(\s|$)/.test(rel) || /mask-icon/.test(rel)) continue;
    let url: string;
    try {
      url = new URL(href.replace(/&amp;/g, '&'), base).toString();
    } catch {
      continue;
    }
    if (!url.startsWith('https://')) continue;
    const sizes = (attr('sizes') ?? '').toLowerCase();
    const n = sizes === 'any' ? 512 : Math.max(0, ...[...sizes.matchAll(/(\d+)x\d+/g)].map((m) => Number(m[1])));
    const size = n || (rel.includes('apple-touch-icon') ? 180 : 32);
    out.push({ url, size, svg: /\.svg(\?|#|$)/i.test(url) || (attr('type') ?? '').includes('svg') });
  }
  // Without a resizer, small raster files fit the vault as they are; with one, larger ones look sharper.
  const score = (c: Candidate): number => (preferLarge ? (c.svg ? 1000 : -Math.abs(c.size - 128)) : c.svg ? -1000 : -Math.abs(c.size - 32));
  return [...new Set(out.sort((a, b) => score(b) - score(a)).map((c) => c.url))];
}

const RASTER = /^image\/(png|jpeg|webp|gif|x-icon|vnd\.microsoft\.icon)$/;

function imageType(res: Response, url: string): string | null {
  const t = (res.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase();
  if (t.startsWith('image/')) return t === 'image/ico' ? 'image/x-icon' : t;
  if (/\.ico(\?|$)/i.test(url)) return 'image/x-icon';
  if (/\.png(\?|$)/i.test(url)) return 'image/png';
  return null;
}

/** The site's icon as a small data URL, or null when it has none the apps can use. */
export async function downloadSiteIcon(pageUrl: string, fetchFn: IconFetch, shrink?: IconShrink): Promise<string | null> {
  const host = siteHost(pageUrl);
  if (!isPublicHost(host)) return null;
  const origin = `https://${host}`;
  const urls: string[] = [];
  const page = await get(fetchFn, `${origin}/`, 'text/html');
  if (page && (page.headers.get('content-type') ?? '').includes('html')) {
    const bytes = await readCapped(page, PAGE_LIMIT * 4).catch(() => null);
    const html = bytes ? new TextDecoder().decode(bytes.subarray(0, PAGE_LIMIT)) : '';
    urls.push(...iconCandidates(html, page.url || `${origin}/`, !!shrink));
  }
  urls.push(`${origin}/favicon.ico`);

  for (const url of [...new Set(urls)].slice(0, 5)) {
    const res = await get(fetchFn, url, 'image/*');
    if (!res) continue;
    const type = imageType(res, url);
    if (!type) continue;
    const bytes = await readCapped(res, IMAGE_LIMIT).catch(() => null);
    if (!bytes?.length) continue;
    let icon: string | null = null;
    if (shrink) icon = await shrink(bytes, type).catch(() => null);
    else if (RASTER.test(type)) icon = `data:${type};base64,${bytesToBase64(bytes)}`;
    if (icon && isEntryIcon(icon)) return icon;
  }
  return null;
}

interface IconVault {
  list(): VaultEntry[];
  setIcon(id: UUID, icon: string | null): Promise<void>;
}

/**
 * Downloads icons for entries that have none, one request set per site, a few sites at a time.
 * Returns how many entries got an icon.
 */
export async function fillMissingIcons(
  vault: IconVault,
  fetchFn: IconFetch,
  opts: { shrink?: IconShrink; misses?: IconMisses; maxSites?: number; now?: number } = {},
): Promise<number> {
  const now = opts.now ?? Date.now();
  const byHost = new Map<string, UUID[]>();
  for (const e of vault.list()) {
    if (e.icon) continue;
    const host = siteHost(e.urls[0]);
    if (!isPublicHost(host)) continue;
    byHost.set(host, [...(byHost.get(host) ?? []), e.id]);
  }
  const hosts: string[] = [];
  for (const host of byHost.keys()) {
    const missed = await opts.misses?.get(host);
    if (missed && now - missed < RETRY_AFTER_MS) continue;
    hosts.push(host);
    if (hosts.length >= (opts.maxSites ?? 25)) break;
  }

  let added = 0;
  const queue = [...hosts];
  const worker = async (): Promise<void> => {
    for (let host = queue.shift(); host; host = queue.shift()) {
      const icon = await downloadSiteIcon(`https://${host}/`, fetchFn, opts.shrink);
      if (!icon) {
        await opts.misses?.set(host, now);
        continue;
      }
      for (const id of byHost.get(host) ?? []) {
        try {
          await vault.setIcon(id, icon);
          added++;
        } catch {
          return; // locked or removed meanwhile
        }
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return added;
}
