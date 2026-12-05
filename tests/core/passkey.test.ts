import { describe, expect, it } from 'vitest';
import { AAGUID, createPasskey, fromB64url, getAssertion, isValidRpId, toB64url } from '../../src/core/passkey';

/** DER ECDSA imzasını Web Crypto'nun beklediği ham r||s biçimine çevirir (yalnızca test). */
function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(64);
  let o = 2;
  for (let i = 0; i < 2; i++) {
    const len = der[o + 1]!;
    let v = der.slice(o + 2, o + 2 + len);
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    out.set(v, i * 32 + (32 - v.length));
    o += 2 + len;
  }
  return out;
}

const origin = 'https://login.example.com';
const challenge = toB64url(crypto.getRandomValues(new Uint8Array(32)));

describe('passkey', () => {
  it('rpId doğrulama', () => {
    expect(isValidRpId('login.example.com', 'login.example.com')).toBe(true);
    expect(isValidRpId('example.com', 'login.example.com')).toBe(true);
    expect(isValidRpId('com', 'login.example.com')).toBe(false); // public suffix
    expect(isValidRpId('evil.com', 'login.example.com')).toBe(false);
    expect(isValidRpId('example.com', 'notexample.com')).toBe(false);
    expect(isValidRpId('com.tr', 'site.com.tr')).toBe(false);
    expect(isValidRpId('site.com.tr', 'www.site.com.tr')).toBe(true);
  });

  it('kayıt + giriş: imza açık anahtarla doğrulanır, clientData doğru', async () => {
    const { credential, result } = await createPasskey({
      origin,
      rpId: 'example.com',
      rpName: 'Example',
      userId: toB64url(new TextEncoder().encode('user-123')),
      userName: 'ali@example.com',
      userDisplayName: 'Ali',
      challenge,
    });
    const cd = JSON.parse(new TextDecoder().decode(fromB64url(result.clientDataJSON)));
    expect(cd).toEqual({ type: 'webauthn.create', challenge, origin, crossOrigin: false });

    // authData: rpIdHash(32) | flags | counter(4) | AAGUID(16) | credIdLen(2) | credId | COSE
    const ad = fromB64url(result.authenticatorData);
    const rpHash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('example.com')));
    expect(ad.slice(0, 32)).toEqual(rpHash);
    expect(ad[32]! & 0x45).toBe(0x45); // UP | UV | AT
    expect(ad.slice(37, 53)).toEqual(AAGUID);
    expect(toB64url(ad.slice(55, 55 + ad[54]!))).toBe(credential.credentialId);

    const get = await getAssertion(credential, { origin, rpId: 'example.com', challenge });
    const pub = await crypto.subtle.importKey('spki', fromB64url(result.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, [
      'verify',
    ]);
    const gad = fromB64url(get.authenticatorData);
    const cdHash = new Uint8Array(await crypto.subtle.digest('SHA-256', fromB64url(get.clientDataJSON)));
    const signed = new Uint8Array([...gad, ...cdHash]);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, derToRaw(fromB64url(get.signature)), signed);
    expect(ok).toBe(true);
    expect(get.userHandle).toBe(credential.userHandle);
  });

  it('başka siteye ait passkey kullanılamaz (phishing koruması)', async () => {
    const { credential } = await createPasskey({
      origin,
      rpId: 'example.com',
      rpName: 'Example',
      userId: 'dXNlcg',
      userName: 'u',
      userDisplayName: 'u',
      challenge,
    });
    await expect(getAssertion(credential, { origin: 'https://evil.com', rpId: 'example.com', challenge })).rejects.toThrow();
    await expect(getAssertion(credential, { origin: 'https://evil.com', rpId: 'evil.com', challenge })).rejects.toThrow();
  });
});
