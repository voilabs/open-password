/**
 * Site icons without contacting the site: first the icon the browser extension saved in the entry
 * (taken from Chrome's own favicon cache), then a bundled brand logo, otherwise the apps draw a
 * letter avatar.
 */
import { BRAND_ICONS } from './brand-icons.data';

/** Largest saved icon, as a data URL (a 32 px PNG is usually 1–3 KB). */
export const MAX_ENTRY_ICON = 12_000;

const SECOND = new Set(['co', 'com', 'org', 'net', 'gov', 'ac', 'edu', 'ne', 'or', 'go']);

/** Host of a saved address ("https://www.github.com/login" or "github.com" → "github.com"). */
export function siteHost(url: string | undefined): string {
  if (!url) return '';
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

/** Name label of a host: "accounts.google.com" → "google", "bbc.co.uk" → "bbc", "ko-fi.com" → "kofi". */
export function siteLabel(host: string): string {
  const parts = host.split('.').filter(Boolean);
  if (parts.length < 2) return '';
  const last = parts[parts.length - 1]!;
  const i = parts.length >= 3 && SECOND.has(parts[parts.length - 2]!) && last.length === 2 ? parts.length - 3 : parts.length - 2;
  return parts[i]!.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export interface BrandIcon {
  /** brand color, "#RRGGBB" */
  readonly color: string;
  /** SVG path on a 24×24 view box */
  readonly path: string;
}

/** Bundled logo for a saved address, if the site is a known brand. */
export function brandIcon(url: string | undefined): BrandIcon | undefined {
  const label = siteLabel(siteHost(url));
  const hit = label ? BRAND_ICONS[label] : undefined;
  return hit ? { color: `#${hit[0]}`, path: hit[1] } : undefined;
}

/** A saved icon the apps may show: a small raster image as a data URL. */
export function isEntryIcon(v: unknown): v is string {
  return typeof v === 'string' && v.length <= MAX_ENTRY_ICON && /^data:image\/(png|jpeg|webp|gif|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/.test(v);
}

/** Logo color on a tile of the brand color: white, or black on light brands (Snapchat yellow). */
export function inkOn(hex: string): '#000000' | '#FFFFFF' {
  const n = parseInt(hex.replace('#', ''), 16);
  const lin = (c: number) => { const x = c / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return l > 0.4 ? '#000000' : '#FFFFFF';
}
