/**
 * SecurityPolicy: the rules every part of autofill shares (background, content script, tests).
 * Pure functions, no chrome.* calls and no DOM.
 */

import { parseHost, registrableDomain } from '@core/url';

const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** The origin of a URL, or null for anything that is not http(s). */
export function originOf(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
  } catch {
    return null;
  }
}

/** Credentials are only handled on HTTPS pages and on this computer's own loopback pages. */
export function isSecurePage(url: string | undefined): url is string {
  const origin = originOf(url);
  return !!origin && (origin.startsWith('https://') || LOCAL.test(origin));
}

/**
 * A frame may see autofill only when it shares the tab's origin. Cross-origin and opaque
 * ("null") frames are refused: an embedded page must not receive the outer site's logins, and
 * the outer page must not harvest the embedded one's.
 */
export function isTrustedFrame(frameOrigin: string | undefined, tabUrl: string | undefined): boolean {
  return isSecurePage(tabUrl) && !!frameOrigin && frameOrigin === originOf(tabUrl);
}

/**
 * Whether a multi-step sign-in may continue from one origin on another. Same origin always;
 * otherwise only between HTTPS hosts of one registrable domain (login.example.com → example.com).
 * Local ports are separate sites.
 */
export function sameLoginSite(a: string, b: string): boolean {
  const x = originOf(a);
  const y = originOf(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (!x.startsWith('https://') || !y.startsWith('https://')) return false;
  const ha = parseHost(x);
  const hb = parseHost(y);
  return !!ha && !!hb && registrableDomain(ha) === registrableDomain(hb);
}

// ---------------------------------------------------------------------------
// Look-alike domains (IDN homographs, digit swaps, a real name used as a subdomain)
// ---------------------------------------------------------------------------

/** RFC 3492 decoder for one label without its "xn--" prefix; null when malformed. */
export function decodePunycode(input: string): string | null {
  const out: number[] = [];
  const split = input.lastIndexOf('-');
  for (let i = 0; i < Math.max(split, 0); i++) out.push(input.charCodeAt(i));
  let n = 128;
  let i = 0;
  let bias = 72;
  for (let pos = split > 0 ? split + 1 : 0; pos < input.length; ) {
    const start = i;
    let weight = 1;
    for (let k = 36; ; k += 36) {
      const c = input.charCodeAt(pos++);
      const digit = c >= 97 && c <= 122 ? c - 97 : c >= 48 && c <= 57 ? c - 22 : -1;
      if (digit < 0) return null;
      i += digit * weight;
      const t = k <= bias ? 1 : k >= bias + 26 ? 26 : k - bias;
      if (digit < t) break;
      weight *= 36 - t;
      if (!Number.isSafeInteger(weight)) return null;
    }
    const size = out.length + 1;
    let delta = start === 0 ? Math.floor((i - start) / 700) : (i - start) >> 1;
    delta += Math.floor(delta / size);
    let k = 0;
    for (; delta > 455; k += 36) delta = Math.floor(delta / 35);
    bias = k + Math.floor((36 * delta) / (delta + 38));
    n += Math.floor(i / size);
    i %= size;
    if (n > 0x10ffff) return null;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}

/** Characters drawn (almost) like a Latin letter: Cyrillic, Greek, and special Latin forms. */
const CONFUSABLE: Readonly<Record<string, string>> = {
  а: 'a', в: 'b', с: 'c', ԁ: 'd', е: 'e', ҽ: 'e', һ: 'h', і: 'i', ј: 'j', к: 'k', ӏ: 'l', м: 'm', п: 'n', о: 'o', р: 'p', ԛ: 'q',
  г: 'r', ѕ: 's', т: 't', у: 'y', ѵ: 'v', ԝ: 'w', х: 'x', ү: 'y', ё: 'e', ї: 'i',
  α: 'a', β: 'b', ε: 'e', η: 'n', ι: 'i', κ: 'k', ν: 'v', ο: 'o', ρ: 'p', τ: 't', υ: 'u', χ: 'x', ω: 'w', γ: 'y',
  ı: 'i', ł: 'l', ø: 'o', đ: 'd', ħ: 'h', ŧ: 't', ɑ: 'a', ɡ: 'g', ß: 'b', æ: 'ae', œ: 'oe', ƅ: 'b', ɩ: 'i',
};

/** The shape a name is read as: "xn--pypal-4ve" and "paypa1" both give the skeleton of "paypal". */
export function skeleton(name: string): string {
  const text = name.split('.').map((l) => (l.startsWith('xn--') ? decodePunycode(l.slice(4)) ?? l : l)).join('.');
  return [...text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()]
    .map((c) => CONFUSABLE[c] ?? c).join('')
    .replace(/0/g, 'o').replace(/[1i|]/g, 'l').replace(/rn/g, 'm').replace(/vv/g, 'w');
}

/**
 * The saved domain a page's host imitates, or null. Two tricks are recognised: a registrable
 * domain that reads the same but is another one, and a real domain put in front of a foreign one
 * ("paypal.com.account-check.example").
 */
export function lookalikeOf(pageUrl: string, savedUrls: Iterable<string>): string | null {
  const host = parseHost(pageUrl);
  if (!host) return null;
  const domain = registrableDomain(host);
  const shape = skeleton(domain);
  const saved = new Set<string>();
  for (const url of savedUrls) {
    const h = parseHost(url);
    if (h?.includes('.') && !/^[\d.]+$/.test(h)) saved.add(registrableDomain(h));
  }
  if (saved.has(domain)) return null;
  const front = host.slice(0, Math.max(0, host.length - domain.length));
  for (const real of saved) {
    if (skeleton(real) === shape || `.${front}`.includes(`.${real}.`)) return real;
  }
  return null;
}
