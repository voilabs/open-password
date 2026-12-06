import { describe, expect, it } from 'vitest';
import { createLinkCode, findLinkCode, InvalidLinkCodeError, LINK_PREFIX, readLinkCode } from '../../src/core/link';
import { validateGitHubConfig } from '../../src/core/storage/github';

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

describe('GitHub token formats', () => {
  it('accepts OAuth tokens (e.g. from `gh auth token`)', () => {
    expect(() => validateGitHubConfig(storage)).not.toThrow();
  });
});
