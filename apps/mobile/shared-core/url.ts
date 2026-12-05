/**
 * URL / alan adı eşleştirme yardımcıları (DOM bağımsız; yalnızca WHATWG URL).
 */

/** Sık kullanılan çok parçalı genel uzantılar (tam PSL yerine hafif liste). */
const MULTI_PART_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk',
  'com.tr', 'net.tr', 'org.tr', 'edu.tr', 'gov.tr', 'gen.tr', 'web.tr',
  'com.au', 'net.au', 'org.au', 'co.nz', 'co.jp', 'ne.jp', 'or.jp',
  'com.br', 'com.mx', 'com.ar', 'co.in', 'co.kr', 'com.cn', 'com.hk', 'co.za',
  'github.io', 'herokuapp.com', 'vercel.app', 'netlify.app', 'pages.dev',
]);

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

/** "login.mail.example.com.tr" → "example.com.tr" */
export function registrableDomain(host: string): string {
  if (isIp(host) || host === 'localhost') return host;
  const parts = host.split('.');
  if (parts.length <= 2) return host;
  const last2 = parts.slice(-2).join('.');
  if (MULTI_PART_SUFFIXES.has(last2)) return parts.slice(-3).join('.');
  return last2;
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
