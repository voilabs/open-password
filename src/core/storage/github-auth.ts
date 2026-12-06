/**
 * "GitHub ile giriş yap": OAuth device flow (RFC 8628). Kullanıcı token kopyalamaz; github.com/login/device
 * sayfasına kısa bir kod girer ve uygulama süresi dolmayan bir OAuth token'ı alır.
 *
 * github.com'daki uç noktalar CORS göndermez: tarayıcı eklentisi izinli arka plandan, masaüstü Tauri'nin
 * HTTP eklentisiyle, mobil doğrudan çağırır.
 *
 * İstemci kimliği gizli değildir (device flow istemci sırrı kullanmaz). Boşsa giriş düğmesi gösterilmez.
 */

import { StorageError, defaultFetch, safeFetch, type FetchLike } from './backend';

/** github.com/settings/developers → OAuth App (Device flow açık) → Client ID. */
export const GITHUB_OAUTH_CLIENT_ID = '';
/** Özel repo okuma/yazma ve yeni özel repo açmak için gereken kapsam. */
export const GITHUB_OAUTH_SCOPE = 'repo';
/** Repo alanı boşsa kullanılan (yoksa oluşturulan) özel repo. */
export const DEFAULT_VAULT_REPO = 'open-password-vault';

const API = 'https://api.github.com';

export const githubLoginAvailable = (clientId: string = GITHUB_OAUTH_CLIENT_ID): boolean => clientId.length > 0;

export interface DeviceCode {
  readonly deviceCode: string;
  /** Kullanıcının github.com/login/device sayfasına gireceği kod, ör. "WDJB-MJHT". */
  readonly userCode: string;
  readonly verificationUri: string;
  /** Saniye. */
  readonly interval: number;
  /** Epoch ms. */
  readonly expiresAt: number;
}

const form = (o: Record<string, string>): string => new URLSearchParams(o).toString();
const formHeaders = { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' };

export async function startDeviceFlow(
  fetchImpl: FetchLike = defaultFetch(),
  clientId: string = GITHUB_OAUTH_CLIENT_ID,
): Promise<DeviceCode> {
  if (!clientId) throw new StorageError('GitHub sign-in is not configured.', 'INVALID_CONFIG');
  const res = await safeFetch(
    fetchImpl,
    'https://github.com/login/device/code',
    { method: 'POST', headers: formHeaders, body: form({ client_id: clientId, scope: GITHUB_OAUTH_SCOPE }) },
    'GitHub',
  );
  const d = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !d || typeof d['device_code'] !== 'string' || typeof d['user_code'] !== 'string') {
    const err = typeof d?.['error_description'] === 'string' ? d['error_description'] : `HTTP ${res.status}`;
    throw new StorageError(`GitHub: ${err}`, 'HTTP', res.status);
  }
  return {
    deviceCode: d['device_code'],
    userCode: d['user_code'],
    verificationUri: typeof d['verification_uri'] === 'string' ? d['verification_uri'] : 'https://github.com/login/device',
    interval: Math.max(5, Number(d['interval']) || 5),
    expiresAt: Date.now() + (Number(d['expires_in']) || 900) * 1000,
  };
}

export type PollResult =
  | { readonly status: 'pending'; readonly interval: number }
  | { readonly status: 'done'; readonly token: string };

/** Tek bir yoklama. "pending" dönerse `interval` saniye sonra tekrar çağrılır. */
export async function pollDeviceFlowOnce(
  dc: DeviceCode,
  fetchImpl: FetchLike = defaultFetch(),
  clientId: string = GITHUB_OAUTH_CLIENT_ID,
): Promise<PollResult> {
  if (Date.now() > dc.expiresAt) throw new StorageError('GitHub: the code expired. Start again.', 'UNAUTHORIZED');
  const res = await safeFetch(
    fetchImpl,
    'https://github.com/login/oauth/access_token',
    {
      method: 'POST',
      headers: formHeaders,
      body: form({ client_id: clientId, device_code: dc.deviceCode, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }),
    },
    'GitHub',
  );
  const d = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (d && typeof d['access_token'] === 'string') return { status: 'done', token: d['access_token'] };
  switch (d?.['error']) {
    case 'authorization_pending':
      return { status: 'pending', interval: dc.interval };
    case 'slow_down':
      return { status: 'pending', interval: Math.max(dc.interval, Number(d['interval']) || dc.interval + 5) };
    case 'expired_token':
      throw new StorageError('GitHub: the code expired. Start again.', 'UNAUTHORIZED');
    case 'access_denied':
      throw new StorageError('GitHub: sign-in was cancelled.', 'UNAUTHORIZED');
    default: {
      const msg = typeof d?.['error_description'] === 'string' ? d['error_description'] : `HTTP ${res.status}`;
      throw new StorageError(`GitHub: ${msg}`, 'HTTP', res.status);
    }
  }
}

const sleep = (ms: number, signal?: AbortSignal): Promise<void> =>
  new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
    });
  });

/** Kullanıcı kodu girene kadar yoklar; token'ı döner. */
export async function waitForDeviceToken(
  dc: DeviceCode,
  opts: { fetch?: FetchLike; clientId?: string; signal?: AbortSignal } = {},
): Promise<string> {
  let interval = dc.interval;
  for (;;) {
    await sleep(interval * 1000, opts.signal);
    const r = await pollDeviceFlowOnce(dc, opts.fetch, opts.clientId);
    if (r.status === 'done') return r.token;
    interval = r.interval;
  }
}

const apiHeaders = (token: string, json = false): Record<string, string> => ({
  Accept: 'application/vnd.github+json',
  Authorization: `Bearer ${token}`,
  'X-GitHub-Api-Version': '2022-11-28',
  ...(json ? { 'Content-Type': 'application/json' } : {}),
});

/**
 * Giriş yapan kullanıcının kasa reposunu hazırlar: `repo` boşsa "kullanici/open-password-vault".
 * Repo yoksa özel olarak oluşturur. Var ve herkese açıksa hata verir (kasa özel repoda durmalı).
 */
export async function ensureVaultRepo(
  token: string,
  repo = '',
  fetchImpl: FetchLike = defaultFetch(),
): Promise<{ repo: string; branch: string; login: string; created: boolean }> {
  const me = await safeFetch(fetchImpl, `${API}/user`, { headers: apiHeaders(token) }, 'GitHub');
  if (!me.ok) throw new StorageError(`GitHub: HTTP ${me.status}`, me.status === 401 ? 'UNAUTHORIZED' : 'HTTP', me.status);
  const login = String(((await me.json()) as { login?: string }).login ?? '');
  if (!login) throw new StorageError('GitHub: user not found.', 'INVALID_RESPONSE');

  const full = repo.trim() || `${login}/${DEFAULT_VAULT_REPO}`;
  const got = await safeFetch(fetchImpl, `${API}/repos/${full}`, { headers: apiHeaders(token) }, 'GitHub');
  if (got.ok) {
    const d = (await got.json()) as { private?: boolean; default_branch?: string };
    if (d.private !== true) throw new StorageError('For safety the repository must be PRIVATE.', 'FORBIDDEN');
    return { repo: full, branch: d.default_branch || 'main', login, created: false };
  }
  if (got.status !== 404) throw new StorageError(`GitHub: HTTP ${got.status}`, 'HTTP', got.status);
  if (!full.toLowerCase().startsWith(`${login.toLowerCase()}/`)) {
    throw new StorageError('Repository not found or the account cannot access it.', 'NOT_FOUND', 404);
  }

  const name = full.slice(login.length + 1);
  const made = await safeFetch(
    fetchImpl,
    `${API}/user/repos`,
    {
      method: 'POST',
      headers: apiHeaders(token, true),
      body: JSON.stringify({ name, private: true, auto_init: true, description: 'Open Password vault (encrypted)' }),
    },
    'GitHub',
  );
  if (!made.ok) throw new StorageError(`GitHub: could not create the repository (HTTP ${made.status}).`, 'HTTP', made.status);
  const d = (await made.json()) as { full_name?: string; default_branch?: string };
  return { repo: d.full_name || full, branch: d.default_branch || 'main', login, created: true };
}
