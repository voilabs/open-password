import { describe, expect, it } from 'vitest';
import {
  base64ToBytes,
  bytesToBase64,
  checkVerifier,
  createKdfParams,
  createVerifier,
  decryptJson,
  deriveKeyFromParams,
  encryptJson,
} from '../../src/core/crypto';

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
});
