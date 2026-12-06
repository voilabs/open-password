import { describe, expect, it } from 'vitest';
import { fromB64url, getAssertion, toB64url } from '../../src/core/passkey';
import { parseImportText } from '../../src/core/transfer';

/* everything a source's export carries, not only logins */

async function p256() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  return { pair, pkcs8 };
}

describe('Bitwarden JSON: klasör, özel alan, kart, kimlik, SSH ve passkey', () => {
  it('passkey özel anahtarıyla gelir ve imza atabilir', async () => {
    const { pair, pkcs8 } = await p256();
    const guid = '0f8e2b1c-4a5d-4e6f-8a9b-0c1d2e3f4a5b';
    const bw = JSON.stringify({
      encrypted: false,
      folders: [{ id: 'f1', name: 'İş' }],
      items: [
        {
          type: 1,
          name: 'GitHub',
          folderId: 'f1',
          favorite: true,
          fields: [
            { name: 'Kurtarma kodu', value: 'abcd-efgh', type: 1 },
            { name: 'Bölge', value: 'EU', type: 0 },
            { name: 'Bağlı', value: null, type: 3 },
          ],
          login: {
            username: 'ali',
            password: 'pw',
            uris: [{ uri: 'https://github.com' }],
            fido2Credentials: [
              {
                credentialId: guid,
                keyType: 'public-key',
                keyAlgorithm: 'ECDSA',
                keyCurve: 'P-256',
                // Bitwarden stores the key as base64; padding and the standard alphabet must both be accepted
                keyValue: btoa(String.fromCharCode(...pkcs8)),
                rpId: 'github.com',
                rpName: 'GitHub',
                userHandle: toB64url(new TextEncoder().encode('user-42')),
                userName: 'ali',
                userDisplayName: 'Ali',
                counter: '0',
                discoverable: 'true',
                creationDate: '2025-05-01T10:00:00.000Z',
              },
              { credentialId: 'b64.AAAA', keyAlgorithm: 'RSA', keyCurve: '', keyValue: 'x', rpId: 'github.com' },
            ],
          },
        },
      ],
    });
    const [e] = parseImportText(bw);
    expect(e).toMatchObject({ title: 'GitHub', tags: ['İş'], favorite: true });
    expect(e?.customFields).toEqual([
      { name: 'Kurtarma kodu', value: 'abcd-efgh', hidden: true },
      { name: 'Bölge', value: 'EU', hidden: false },
    ]);
    expect(e?.passkeys).toHaveLength(1);
    const pk = e!.passkeys![0]!;
    expect(pk).toMatchObject({ rpId: 'github.com', rpName: 'GitHub', userName: 'ali', userDisplayName: 'Ali', alg: -7 });
    expect([...fromB64url(pk.credentialId)]).toEqual(guid.replace(/-/g, '').match(/../g)!.map((h) => parseInt(h, 16)));
    expect(new TextDecoder().decode(fromB64url(pk.userHandle))).toBe('user-42');

    // the imported key really signs, and the site's stored public key verifies it
    const res = await getAssertion(pk, { origin: 'https://github.com', rpId: 'github.com', challenge: toB64url(new Uint8Array(32)) });
    expect(res.id).toBe(pk.credentialId);
    const der = fromB64url(res.signature);
    expect(der[0]).toBe(0x30);
    const signed = new Uint8Array([
      ...fromB64url(res.authenticatorData),
      ...new Uint8Array(await crypto.subtle.digest('SHA-256', fromB64url(res.clientDataJSON))),
    ]);
    // DER → raw r||s for WebCrypto verify
    const int = (at: number) => {
      const len = der[at + 1]!;
      const bytes = der.slice(at + 2, at + 2 + len);
      const trimmed = bytes[0] === 0 ? bytes.slice(1) : bytes;
      const out = new Uint8Array(32);
      out.set(trimmed, 32 - trimmed.length);
      return { out, next: at + 2 + len };
    };
    const r = int(2);
    const s = int(r.next);
    const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, new Uint8Array([...r.out, ...s.out]), signed);
    expect(ok).toBe(true);
  });

  it('kartları, kimlikleri, SSH anahtarlarını ve notları özel alanlarla getirir; silinenleri atlar', () => {
    const bw = JSON.stringify({
      encrypted: false,
      folders: [],
      items: [
        {
          type: 3,
          name: 'Ziraat Kartı',
          notes: 'maaş',
          card: { cardholderName: 'Ali Veli', brand: 'Visa', number: '4111111111111111', expMonth: '7', expYear: '2029', code: '123' },
        },
        {
          type: 4,
          name: 'Kimliğim',
          identity: { firstName: 'Ali', lastName: 'Veli', email: 'ali@example.com', address1: 'Bağdat Cd. 1', city: 'İstanbul', ssn: '12345678901', passportNumber: 'U1234567' },
        },
        { type: 5, name: 'Sunucu', sshKey: { privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----', publicKey: 'ssh-ed25519 AAAA', keyFingerprint: 'SHA256:xyz' } },
        { type: 2, name: 'Wi-Fi notu', notes: 'şifre: 1234' },
        { type: 1, name: 'Silinmiş', deletedDate: '2025-01-01T00:00:00Z', login: { password: 'x' } },
      ],
    });
    const out = parseImportText(bw);
    expect(out.map((e) => e.title)).toEqual(['Ziraat Kartı', 'Kimliğim', 'Sunucu', 'Wi-Fi notu']);
    expect(out[0]?.notes).toBe('maaş');
    expect(out[0]?.customFields).toEqual([
      { name: 'Cardholder name', value: 'Ali Veli', hidden: false },
      { name: 'Brand', value: 'Visa', hidden: false },
      { name: 'Card number', value: '4111111111111111', hidden: true },
      { name: 'Expiry', value: '07/2029', hidden: false },
      { name: 'Security code', value: '123', hidden: true },
    ]);
    expect(out[1]?.email).toBe('ali@example.com');
    expect(out[1]?.customFields).toContainEqual({ name: 'Social security number', value: '12345678901', hidden: true });
    expect(out[1]?.customFields).toContainEqual({ name: 'Address', value: 'Bağdat Cd. 1', hidden: false });
    expect(out[2]?.customFields[0]).toEqual({ name: 'Private key', value: '-----BEGIN OPENSSH PRIVATE KEY-----', hidden: true });
    expect(out[3]?.notes).toBe('şifre: 1234');
  });

  it('şifreli Bitwarden dışa aktarımını açık bir hatayla reddeder', () => {
    expect(() => parseImportText(JSON.stringify({ encrypted: true, data: 'x' }))).toThrow(/Şifreli Bitwarden/);
  });
});

describe('Proton Pass JSON: kart, kimlik ve ek alanlar', () => {
  it('kartı ve kimliği özel alanlarla, ek alanları girişte getirir; takma adları atlar', () => {
    const json = JSON.stringify({
      encrypted: false,
      vaults: {
        v: {
          name: 'Kişisel',
          items: [
            {
              state: 1,
              data: {
                type: 'creditCard',
                metadata: { name: 'Kart' },
                content: { cardholderName: 'Ali', number: '4111', verificationNumber: '999', expirationDate: '2029-07', pin: '' },
                extraFields: [],
              },
            },
            {
              state: 1,
              data: {
                type: 'identity',
                metadata: { name: 'Ben' },
                content: { fullName: 'Ali Veli', passportNumber: 'U1', extraSections: [{ sectionName: 'Ek', sectionFields: [] }] },
                extraFields: [],
              },
            },
            {
              state: 1,
              data: {
                type: 'login',
                metadata: { name: 'Site' },
                content: { itemUsername: 'ali', password: 'pw', urls: [] },
                extraFields: [{ fieldName: 'Güvenlik sorusu', type: 'hidden', data: { content: 'kedi' } }],
              },
            },
            { state: 1, data: { type: 'alias', metadata: { name: 'takma' }, content: {} } },
          ],
        },
      },
    });
    const out = parseImportText(json);
    expect(out.map((e) => e.title)).toEqual(['Kart', 'Ben', 'Site']);
    expect(out[0]?.customFields).toEqual([
      { name: 'Cardholder name', value: 'Ali', hidden: false },
      { name: 'Number', value: '4111', hidden: true },
      { name: 'Verification number', value: '999', hidden: true },
      { name: 'Expiration date', value: '2029-07', hidden: false },
    ]);
    expect(out[0]?.tags).toEqual(['Kişisel']);
    expect(out[1]?.customFields).toContainEqual({ name: 'Passport number', value: 'U1', hidden: true });
    expect(out[2]?.customFields).toEqual([{ name: 'Güvenlik sorusu', value: 'kedi', hidden: true }]);
  });
});

describe('CSV: 1Password etiketleri ve LastPass notları', () => {
  it('1Password CSV etiketlerini, favoriyi ve OTP sütununu okur', () => {
    const csv = [
      'Title,Url,Username,Password,OTPAuth,Favorite,Archived,Tags,Notes',
      '"Figma","https://figma.com","ali","pw","otpauth://totp/Figma:ali?secret=JBSWY3DPEHPK3PXP","true","false","iş, tasarım","not"',
    ].join('\n');
    const [e] = parseImportText(csv);
    expect(e).toMatchObject({ title: 'Figma', username: 'ali', favorite: true, tags: ['iş', 'tasarım'], notes: 'not' });
    expect(e?.totp?.secret).toBe('JBSWY3DPEHPK3PXP');
  });

  it('LastPass kart notunu alanlara ayırır ve http://sn adresini atar', () => {
    const csv = [
      'url,username,password,totp,extra,name,grouping,fav',
      '"http://sn","","","","NoteType:Credit Card\nLanguage:en-US\nName on Card:Ali Veli\nNumber:4111111111111111\nSecurity Code:123\nNotes:kartın notu","Visa","Kartlar","1"',
    ].join('\n');
    const [e] = parseImportText(csv);
    expect(e).toMatchObject({ title: 'Visa', urls: [], tags: ['Kartlar'], favorite: true, notes: 'kartın notu' });
    expect(e?.customFields).toContainEqual({ name: 'Type', value: 'Credit Card', hidden: false });
    expect(e?.customFields).toContainEqual({ name: 'Number', value: '4111111111111111', hidden: true });
    expect(e?.customFields).toContainEqual({ name: 'Security Code', value: '123', hidden: true });
  });
});
