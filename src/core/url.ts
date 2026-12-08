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

/** Kayıt URL'si ile sayfa URL'sini karşılaştırır. */
export function matchUrl(entryUrl: string, pageUrl: string): MatchQuality {
  const a = parseHost(entryUrl);
  const b = parseHost(pageUrl);
  if (!a || !b) return 'none';
  if (a === b) return 'exact';
  return registrableDomain(a) === registrableDomain(b) ? 'domain' : 'none';
}
