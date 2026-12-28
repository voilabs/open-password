/**
 * URL / alan adı eşleştirme yardımcıları (DOM bağımsız; yalnızca WHATWG URL).
 */

import { PSL_RULES } from './psl.generated';

let rules: Set<string> | null = null;
const ruleSet = (): Set<string> => (rules ??= new Set(PSL_RULES.split('\n')));

/**
 * The host's public suffix by the Public Suffix List algorithm (ICANN and private sections):
 * an exception rule wins, otherwise the longest matching rule, otherwise the last label.
 * "a.b.example.co.uk" → "co.uk", "site.web.app" → "web.app".
 */
export function publicSuffix(host: string): string {
  const labels = host.split('.');
  const set = ruleSet();
  for (let i = 0; i < labels.length - 1; i++) {
    if (set.has(`!${labels.slice(i).join('.')}`)) return labels.slice(i + 1).join('.');
  }
  for (let i = 0; i < labels.length; i++) {
    const candidate = labels.slice(i).join('.');
    if (set.has(candidate)) return candidate;
    if (i + 1 < labels.length && set.has(`*.${labels.slice(i + 1).join('.')}`)) return candidate;
  }
  return labels[labels.length - 1]!;
}

export function parseHost(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.hostname.toLowerCase().replace(/\.$/, '') || null;
  } catch {
    return null;
  }
}

function isIp(host: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':');
}

/** "login.mail.example.com.tr" → "example.com.tr". A host that is itself a public suffix stays as it is. */
export function registrableDomain(host: string): string {
  if (isIp(host) || host === 'localhost') return host;
  const suffix = publicSuffix(host);
  if (suffix === host) return host;
  const rest = host.slice(0, host.length - suffix.length - 1);
  return `${rest.slice(rest.lastIndexOf('.') + 1)}.${suffix}`;
}

export type MatchQuality = 'exact' | 'domain' | 'none';

/**
 * How widely a saved login applies:
 *  - 'host'   (default): only the saved host itself, plus its "www." twin. A login for a.example.com
 *              does not show up on b.example.com.
 *  - 'domain': every host under the same registrable domain (Public Suffix List based, so
 *              victim.github.io never matches attacker.github.io).
 *  - 'origin': same scheme, host and port (no "www." twin).
 *  - 'prefix': same origin, and the page's path lies under the saved path.
 *  - 'exact':  same origin and path (and the same query, when one was saved).
 */
export type UrlMatchMode = 'host' | 'domain' | 'origin' | 'prefix' | 'exact';

/**
 * "www.example.com" → "example.com"; other hosts stay as they are. A "www." label that is itself
 * the registrant under a public suffix ("www.github.io", "www.ck") is kept: "github.io" is not its twin.
 */
export function stripWww(host: string): string {
  if (!host.startsWith('www.') || host.length <= 4) return host;
  const rest = host.slice(4);
  return isIp(rest) || publicSuffix(rest) === rest ? host : rest;
}

/** Two hosts are the same site for a "host" match: identical, or differing only by a leading "www.". */
export function sameHost(a: string, b: string): boolean {
  return a === b || stripWww(a) === stripWww(b);
}

function parseUrl(input: string): URL | null {
  const s = input.trim();
  if (!parseHost(s)) return null;
  return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
}

/** The strict modes: the origin must be identical, then the path decides. */
function matchStrict(entryUrl: string, pageUrl: string, mode: 'origin' | 'prefix' | 'exact'): boolean {
  const a = parseUrl(entryUrl);
  const b = parseUrl(pageUrl);
  if (!a || !b || a.origin !== b.origin) return false;
  if (mode === 'origin') return true;
  if (mode === 'exact') return a.pathname === b.pathname && (!a.search || a.search === b.search);
  // "/team" covers "/team" and "/team/login", never "/teammate"
  const base = a.pathname.replace(/\/+$/, '');
  return b.pathname === base || b.pathname.startsWith(`${base}/`);
}

/** Kayıt URL'si ile sayfa URL'sini karşılaştırır. */
export function matchUrl(entryUrl: string, pageUrl: string, mode: UrlMatchMode = 'host'): MatchQuality {
  const a = parseHost(entryUrl);
  const b = parseHost(pageUrl);
  if (!a || !b) return 'none';
  if (mode === 'origin' || mode === 'prefix' || mode === 'exact') return matchStrict(entryUrl, pageUrl, mode) ? 'exact' : 'none';
  if (sameHost(a, b)) return 'exact';
  if (mode !== 'domain') return 'none';
  return registrableDomain(a) === registrableDomain(b) ? 'domain' : 'none';
}

/** Whether a host falls within a WebAuthn RP ID's scope (the RP ID itself or one of its subdomains). */
export function hostInRpScope(host: string, rpId: string): boolean {
  return host === rpId || host.endsWith(`.${rpId}`);
}
