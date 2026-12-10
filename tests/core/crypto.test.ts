import * as nodeCrypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  ARGON2_DEFAULTS,
  CryptoError,
  base64ToBytes,
  bytesToBase64,
  checkVerifier,
  createKdfParams,
  createPbkdf2KdfParams,
  createVerifier,
  decryptJson,
  deriveKeyFromParams,
  encryptJson,
  exportRawKey,
  isLegacyKdf,
} from '../../src/core/crypto';
import { EncryptedCache, MemoryStore } from '../../src/core/storage/adapter';
import type { KdfParams } from '../../src/core/types';
import { SyncEngine } from '../../src/core/storage/sync';
import { Vault, emptyEntryInput } from '../../src/core/vault';

// Node 24 ships crypto.argon2Sync (OpenSSL); @types/node 22 does not declare it yet.
const { argon2Sync } = nodeCrypto as unknown as {
  argon2Sync(algorithm: 'argon2id', p: { message: Buffer; nonce: Buffer; memory: number; passes: number; parallelism: number; tagLength: number }): Buffer;
};

describe('crypto', () => {
  it('base64 round-trip', () => {
    for (let n = 0; n < 20; n++) {
      const b = crypto.getRandomValues(new Uint8Array(n));
      expect(base64ToBytes(bytesToBase64(b))).toEqual(b);
    }
    expect(bytesToBase64(new TextEncoder().encode('foobar'))).toBe('Zm9vYmFy');
  });

  it('encrypt/decrypt + wrong password rejected', async () => {
    const kdf = createKdfParams();
    const key = await deriveKeyFromParams('correct horse', kdf);
    const file = await encryptJson(key, kdf.salt, { a: 1, s: 'şifre' });
    expect(file.v).toBe(1);
    expect(base64ToBytes(file.iv).length).toBe(12);
    expect(await decryptJson(key, file)).toEqual({ a: 1, s: 'şifre' });

    const verifier = await createVerifier(key, kdf.salt);
    const wrong = await deriveKeyFromParams('wrong', kdf);
    expect(await checkVerifier(key, verifier)).toBe(true);
    expect(await checkVerifier(wrong, verifier)).toBe(false);
  }, 30_000);

  it('new vaults use Argon2id with the default cost', () => {
    const kdf = createKdfParams();
    expect(kdf).toMatchObject({ algorithm: 'Argon2id', ...ARGON2_DEFAULTS });
    expect(base64ToBytes(kdf.salt).length).toBe(16);
    expect(isLegacyKdf(kdf)).toBe(false);
    expect(isLegacyKdf(createPbkdf2KdfParams())).toBe(true);
  });

  it('Argon2id output matches the native RFC 9106 implementation', async () => {
    const kdf = createKdfParams({ memory: 19_456, iterations: 2, parallelism: 1 });
    const key = await deriveKeyFromParams('correct horse şifre', kdf, true);
    const expected = argon2Sync('argon2id', {
      message: Buffer.from('correct horse şifre'.normalize('NFKC')),
      nonce: Buffer.from(base64ToBytes(kdf.salt)),
      memory: 19_456,
      passes: 2,
      parallelism: 1,
      tagLength: 32,
    });
    expect(await exportRawKey(key)).toBe(expected.toString('base64'));
  }, 30_000);

  it('rejects unknown algorithms and out-of-range costs', async () => {
    const salt = createKdfParams().salt;
    const bad: unknown[] = [
      { algorithm: 'scrypt', salt },
      { algorithm: 'Argon2id', memory: 1024, iterations: 3, parallelism: 1, salt },
      { algorithm: 'Argon2id', memory: 4_194_304, iterations: 3, parallelism: 1, salt },
      { algorithm: 'Argon2id', memory: 65_536, iterations: 1, parallelism: 1, salt },
      { algorithm: 'Argon2id', memory: 65_536, iterations: 3, parallelism: 0, salt },
      { algorithm: 'PBKDF2', hash: 'SHA-256', iterations: 1000, salt },
      { algorithm: 'PBKDF2', hash: 'SHA-256', iterations: 50_000_000, salt },
    ];
    for (const params of bad) {
      await expect(deriveKeyFromParams('pw', params as KdfParams)).rejects.toBeInstanceOf(CryptoError);
    }
  });

  it('legacy PBKDF2 vaults still open and upgrade to Argon2id on password change', async () => {
    const cache = new EncryptedCache(new MemoryStore());
    const kdf = createPbkdf2KdfParams();
    const key = await deriveKeyFromParams('old password', kdf);
    await new SyncEngine(null, cache).saveMeta({ v: 1, kdf, verifier: await createVerifier(key, kdf.salt), createdAt: new Date().toISOString() });
    const meta = (await Vault.loadMeta(null, cache))!;
    expect(meta.kdf.algorithm).toBe('PBKDF2');
    const vault = await Vault.unlock('old password', meta, null, cache);
    await vault.add({ ...emptyEntryInput(), title: 'Mail' });

    const { meta: next } = await vault.rekey('new password', null, cache);
    expect(next.kdf.algorithm).toBe('Argon2id');
    const reopened = await Vault.unlock('new password', next, null, cache);
    expect(reopened.list().map((e) => e.title)).toEqual(['Mail']);
  }, 60_000);
});
