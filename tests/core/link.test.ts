import { describe, expect, it } from 'vitest';
import { createLinkCode, findLinkCode, InvalidLinkCodeError, LINK_PREFIX, readLinkCode } from '../../src/core/link';
import {
  DEFAULT_VAULT_REPO,
  ensureVaultRepo,
  pollDeviceFlowOnce,
  startDeviceFlow,
  type DeviceCode,
} from '../../src/core/storage/github-auth';
import { validateGitHubConfig, type FetchLike } from '../../src/core/storage/github';

const storage = { kind: 'github' as const, repo: 'me/vault', token: 'gho_' + 'x'.repeat(36), branch: 'main' };

describe('device link code', () => {
  it('round-trips with the master password', async () => {
    const code = await createLinkCode('correct horse battery', { name: 'Personal', storage });
    expect(code.startsWith(LINK_PREFIX)).toBe(true);
    expect(code).not.toContain('gho_');
    expect(await readLinkCode(`  ${code}\n`, 'correct horse battery')).toEqual({ name: 'Personal', storage });
  });

  it('rejects the wrong password', async () => {
    const code = await createLinkCode('correct horse battery', { storage });
    await expect(readLinkCode(code, 'wrong password!!')).rejects.toMatchObject({ name: 'WrongPasswordError' });
  });

  it('rejects tampered or foreign text', async () => {
    const code = await createLinkCode('correct horse battery', { storage });
    const bad = code.slice(0, -4) + (code.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    await expect(readLinkCode(bad, 'correct horse battery')).rejects.toMatchObject({ name: 'WrongPasswordError' });
    await expect(readLinkCode('hello', 'correct horse battery')).rejects.toBeInstanceOf(InvalidLinkCodeError);
    expect(findLinkCode(`Scan: ${code} end`)).toBe(code);
  });
});

describe('GitHub sign-in (device flow)', () => {
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

  it('accepts OAuth token formats', () => {
    expect(() => validateGitHubConfig(storage)).not.toThrow();
  });

  it('starts and polls', async () => {
    const calls: string[] = [];
    let polls = 0;
    const f: FetchLike = async (url, init) => {
      calls.push(`${init?.method} ${url} ${String(init?.body)}`);
      if (url.endsWith('/login/device/code')) {
        return json(200, { device_code: 'dev', user_code: 'ABCD-EFGH', verification_uri: 'https://github.com/login/device', interval: 5, expires_in: 900 });
      }
      polls++;
      if (polls === 1) return json(200, { error: 'authorization_pending' });
      if (polls === 2) return json(200, { error: 'slow_down', interval: 10 });
      return json(200, { access_token: 'gho_token', token_type: 'bearer' });
    };
    const dc = await startDeviceFlow(f, 'client123');
    expect(dc.userCode).toBe('ABCD-EFGH');
    expect(calls[0]).toContain('client_id=client123');
    expect(calls[0]).toContain('scope=repo');
    expect(await pollDeviceFlowOnce(dc, f, 'client123')).toEqual({ status: 'pending', interval: 5 });
    expect(await pollDeviceFlowOnce(dc, f, 'client123')).toEqual({ status: 'pending', interval: 10 });
    expect(await pollDeviceFlowOnce(dc, f, 'client123')).toEqual({ status: 'done', token: 'gho_token' });
  });

  it('reports a denied sign-in and an expired code', async () => {
    const dc: DeviceCode = { deviceCode: 'd', userCode: 'u', verificationUri: '', interval: 5, expiresAt: Date.now() + 60_000 };
    const denied: FetchLike = async () => json(200, { error: 'access_denied' });
    await expect(pollDeviceFlowOnce(dc, denied, 'c')).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(pollDeviceFlowOnce({ ...dc, expiresAt: Date.now() - 1 }, denied, 'c')).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('creates a private vault repository when none is named', async () => {
    let created: unknown;
    const f: FetchLike = async (url, init) => {
      if (url.endsWith('/user')) return json(200, { login: 'ali' });
      if (url.endsWith(`/repos/ali/${DEFAULT_VAULT_REPO}`)) return json(404, {});
      if (url.endsWith('/user/repos')) {
        created = JSON.parse(String(init?.body));
        return json(201, { full_name: `ali/${DEFAULT_VAULT_REPO}`, default_branch: 'main' });
      }
      return json(500, {});
    };
    expect(await ensureVaultRepo('gho_t', '', f)).toEqual({ repo: `ali/${DEFAULT_VAULT_REPO}`, branch: 'main', login: 'ali', created: true });
    expect(created).toMatchObject({ name: DEFAULT_VAULT_REPO, private: true, auto_init: true });
  });

  it('uses an existing private repository and refuses a public one', async () => {
    const f = (isPrivate: boolean): FetchLike => async (url) =>
      url.endsWith('/user') ? json(200, { login: 'ali' }) : json(200, { private: isPrivate, default_branch: 'trunk' });
    expect(await ensureVaultRepo('gho_t', 'ali/mine', f(true))).toMatchObject({ repo: 'ali/mine', branch: 'trunk', created: false });
    await expect(ensureVaultRepo('gho_t', 'ali/mine', f(false))).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });
});
