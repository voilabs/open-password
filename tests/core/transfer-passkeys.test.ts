import { describe, expect, it } from 'vitest';
import { fromB64url, getAssertion, toB64url } from '../../src/core/passkey';
import { parseImportFile, parseImportText } from '../../src/core/transfer';
import type { PasskeyCredential } from '../../src/core/types';

/* passkeys from every source that lets the private key out: each one must really sign */

const enc = new TextEncoder();

async function p256() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { pair, pkcs8, jwk };
}

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const pem = (b: Uint8Array) => `-----BEGIN PRIVATE KEY-----\n${b64(b).match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----\n`;

/** Signs with the imported key and checks the signature against the original public key. */
async function expectSigns(pk: PasskeyCredential, publicKey: CryptoKey) {
  const res = await getAssertion(pk, { origin: `https://${pk.rpId}`, rpId: pk.rpId, challenge: toB64url(crypto.getRandomValues(new Uint8Array(32))) });
  expect(res.id).toBe(pk.credentialId);
  const der = fromB64url(res.signature);
  expect(der[0]).toBe(0x30);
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
  const signed = new Uint8Array([
    ...fromB64url(res.authenticatorData),
    ...new Uint8Array(await crypto.subtle.digest('SHA-256', fromB64url(res.clientDataJSON))),
  ]);
  expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, publicKey, new Uint8Array([...r.out, ...s.out]), signed)).toBe(true);
}

/* ------------------------------------------------------------ CXF */

describe('FIDO CXF 1.0', () => {
  it('passkey, giriş, TOTP, not, kart ve koleksiyonları getirir', async () => {
    const { pair, pkcs8 } = await p256();
    const credId = crypto.getRandomValues(new Uint8Array(16));
    const cxf = {
      version: { major: 1, minor: 0 },
      exporterRpId: 'apple.com',
      exporterDisplayName: 'Passwords',
      timestamp: 1760000000,
      accounts: [
        {
          id: 'YWNj',
          username: '',
          email: 'me@example.com',
          collections: [{ id: 'Y29s', title: 'İş', items: [{ item: 'aXQx' }] }],
          items: [
            {
              id: 'aXQx',
              creationAt: 1700000000,
              title: 'GitHub',
              favorite: true,
              scope: { urls: ['https://github.com/login'], androidApps: [] },
              credentials: [
                { type: 'basic-auth', username: { fieldType: 'email', value: 'ali@example.com' }, password: { fieldType: 'concealed-string', value: 'pw' } },
                { type: 'totp', secret: 'JBSWY3DPEHPK3PXP', period: 30, digits: 6, algorithm: 'sha1', issuer: 'GitHub', username: 'ali' },
                { type: 'note', content: { fieldType: 'string', value: 'kurtarma kodları kasada' } },
                {
                  type: 'passkey',
                  credentialId: toB64url(credId),
                  rpId: 'github.com',
                  username: 'ali',
                  userDisplayName: 'Ali',
                  userHandle: toB64url(enc.encode('user-42')),
                  key: toB64url(pkcs8),
                },
              ],
              tags: ['dev'],
            },
            {
              id: 'aXQy',
              title: 'Visa',
              credentials: [
                {
                  type: 'credit-card',
                  number: { fieldType: 'concealed-string', value: '4111111111111111' },
                  fullName: { fieldType: 'string', value: 'Ali Veli' },
                  expiryDate: { fieldType: 'year-month', value: '2030-04' },
                  verificationNumber: { fieldType: 'concealed-string', value: '123' },
                },
              ],
            },
            {
              id: 'aXQz',
              title: 'example.org',
              // a passkey-only item with an RSA key: Open Password cannot sign with it, so it is dropped
              credentials: [{ type: 'passkey', credentialId: 'AAAA', rpId: 'example.org', username: 'x', userDisplayName: 'x', userHandle: 'AA', key: 'MIIB' }],
            },
          ],
        },
      ],
    };
    const [login, card, rsa] = parseImportText(JSON.stringify(cxf));
    expect(login).toMatchObject({
      title: 'GitHub',
      username: 'ali@example.com',
      password: 'pw',
      urls: ['https://github.com/login'],
      notes: 'kurtarma kodları kasada',
      tags: ['İş', 'dev'],
      favorite: true,
      totp: { secret: 'JBSWY3DPEHPK3PXP', digits: 6, period: 30, algorithm: 'SHA1' },
    });
    const pk = login!.passkeys![0]!;
    expect(pk).toMatchObject({ rpId: 'github.com', userName: 'ali', userDisplayName: 'Ali', alg: -7, createdAt: new Date(1700000000_000).toISOString() });
    expect(fromB64url(pk.credentialId)).toEqual(credId);
    expect(new TextDecoder().decode(fromB64url(pk.userHandle))).toBe('user-42');
    await expectSigns(pk, pair.publicKey);

    expect(card?.customFields).toEqual([
      { name: 'Number', value: '4111111111111111', hidden: true },
      { name: 'Full name', value: 'Ali Veli', hidden: false },
      { name: 'Expiry date', value: '2030-04', hidden: false },
      { name: 'Verification number', value: '123', hidden: true },
    ]);
    expect(rsa?.passkeys).toBeUndefined();
  });
});

/* ------------------------------------------------------------ KeePassXC */

describe('KeePassXC', () => {
  it('XML dışa aktarımındaki KPEX_PASSKEY_* niteliklerini passkey yapar; çöp kutusunu atlar', async () => {
    const { pair, pkcs8 } = await p256();
    const credId = toB64url(crypto.getRandomValues(new Uint8Array(32)));
    const handle = toB64url(enc.encode('kpxc-user'));
    const str = (k: string, v: string) => `<String><Key>${k}</Key><Value>${v}</Value></String>`;
    const xml = `<?xml version="1.0" encoding="utf-8" standalone="yes"?>
<KeePassFile>
  <Meta><RecycleBinUUID>cmVjeWNsZQ==</RecycleBinUUID></Meta>
  <Root>
    <Group>
      <UUID>cm9vdA==</UUID><Name>Root</Name>
      <Group>
        <UUID>d2Vi</UUID><Name>Web</Name>
        <Entry>
          <UUID>ZTE=</UUID>
          <Tags>Passkey;work</Tags>
          <Times><CreationTime>2025-03-01T08:00:00Z</CreationTime></Times>
          ${str('Title', 'webauthn.io')}
          ${str('UserName', 'veli')}
          ${str('Password', '')}
          ${str('URL', 'https://webauthn.io')}
          ${str('Notes', 'a &amp; b')}
          ${str('otp', 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP&amp;period=30&amp;digits=6')}
          ${str('KPEX_PASSKEY_CREDENTIAL_ID', credId)}
          ${str('KPEX_PASSKEY_PRIVATE_KEY_PEM', pem(pkcs8))}
          ${str('KPEX_PASSKEY_RELYING_PARTY', 'webauthn.io')}
          ${str('KPEX_PASSKEY_USERNAME', 'veli')}
          ${str('KPEX_PASSKEY_USER_HANDLE', handle)}
          ${str('KPEX_PASSKEY_FLAG_BE', '1')}
          ${str('Recovery PIN', '9999')}
          <History><Entry>${str('Title', 'old')}</Entry></History>
        </Entry>
      </Group>
      <Group>
        <UUID>cmVjeWNsZQ==</UUID><Name>Recycle Bin</Name>
        <Entry>${str('Title', 'silinmiş')}${str('Password', 'x')}</Entry>
      </Group>
    </Group>
  </Root>
</KeePassFile>`;
    const out = parseImportText(xml);
    expect(out).toHaveLength(1);
    const e = out[0]!;
    expect(e).toMatchObject({ title: 'webauthn.io', username: 'veli', urls: ['https://webauthn.io'], notes: 'a & b', tags: ['Web', 'work'] });
    expect(e.totp?.secret).toBe('JBSWY3DPEHPK3PXP');
    expect(e.customFields).toEqual([{ name: 'Recovery PIN', value: '9999', hidden: true }]);
    const pk = e.passkeys![0]!;
    expect(pk).toMatchObject({ credentialId: credId, userHandle: handle, rpId: 'webauthn.io', userName: 'veli', createdAt: '2025-03-01T08:00:00Z' });
    await expectSigns(pk, pair.publicKey);
  });

  it('korumalı alanlı XML için anlaşılır hata verir', () => {
    expect(() => parseImportText('<KeePassFile><Root><Group><Entry><String><Key>Password</Key><Value Protected="True">abc=</Value></String></Entry></Group></Root></KeePassFile>')).toThrow(/korumalı/);
  });

  it('.passkey dosyasını okur', async () => {
    const { pair, pkcs8 } = await p256();
    const file = {
      relyingParty: 'passkeys.io',
      url: 'https://passkeys.io',
      username: 'deniz',
      credentialId: toB64url(crypto.getRandomValues(new Uint8Array(16))),
      userHandle: toB64url(enc.encode('d')),
      privateKey: pem(pkcs8),
    };
    const [e] = parseImportText(JSON.stringify(file));
    expect(e).toMatchObject({ title: 'passkeys.io', username: 'deniz', urls: ['https://passkeys.io'] });
    await expectSigns(e!.passkeys![0]!, pair.publicKey);
  });
});

/* ------------------------------------------------------------ Proton Pass */

/** Minimal MessagePack encoder shaped like rmp_serde::to_vec_named output. */
function mp(v: unknown): number[] {
  if (v === null) return [0xc0];
  if (typeof v === 'boolean') return [v ? 0xc3 : 0xc2];
  if (typeof v === 'number') {
    if (v >= 0 && v < 128) return [v];
    if (v < 0 && v >= -32) return [v + 0x100];
    if (v >= 0 && v < 0x10000) return [0xcd, v >> 8, v & 0xff];
    return [0xd2, (v >>> 24) & 0xff, (v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff];
  }
  if (typeof v === 'string') {
    const b = [...enc.encode(v)];
    return b.length < 32 ? [0xa0 | b.length, ...b] : [0xd9, b.length, ...b];
  }
  if (v instanceof Uint8Array) return v.length < 256 ? [0xc4, v.length, ...v] : [0xc5, v.length >> 8, v.length & 0xff, ...v];
  if (Array.isArray(v)) {
    const body = v.flatMap(mp);
    return v.length < 16 ? [0x90 | v.length, ...body] : [0xdc, v.length >> 8, v.length & 0xff, ...body];
  }
  const entries = Object.entries(v as Record<string, unknown>);
  return [0x80 | entries.length, ...entries.flatMap(([k, x]) => [...mp(k), ...mp(x)])];
}

describe('Proton Pass', () => {
  async function protonExport(asByteArray: boolean) {
    const { pair, jwk } = await p256();
    const d = fromB64url(jwk.d!);
    const x = fromB64url(jwk.x!);
    const y = fromB64url(jwk.y!);
    const cid = crypto.getRandomValues(new Uint8Array(16));
    const tag = (t: string, c: unknown) => ({ t, c });
    // Vec<u8> without serde_bytes is written as an array of numbers; Bytes values as bin
    const bytes = (b: Uint8Array) => (asByteArray ? [...b] : b);
    const inner = mp({
      key: { kty: tag('assign', 'EC2'), kid: [], alg: tag('assign', 'ES256'), kops: [], biv: [], par: [[tag('int', -1), tag('int', 1)], [tag('int', -2), tag('bytes', bytes(x))], [tag('int', -3), tag('bytes', bytes(y))], [tag('int', -4), tag('bytes', bytes(d))]] },
      cid: bytes(cid),
      rid: 'proton.me',
      uhd: bytes(enc.encode('proton-user')),
      cnt: 0,
      udn: 'Deniz',
      un: 'deniz@proton.me',
    });
    const content = new Uint8Array(mp({ c: asByteArray ? inner : new Uint8Array(inner), v: 1 }));
    const json = {
      encrypted: false,
      vaults: {
        v1: {
          name: 'Kişisel',
          items: [
            {
              state: 1,
              data: {
                type: 'login',
                metadata: { name: 'Proton', note: '' },
                content: {
                  itemEmail: 'deniz@proton.me',
                  itemUsername: '',
                  password: 'pw',
                  urls: [],
                  totpUri: '',
                  passkeys: [{ keyId: 'k1', content: b64(content), domain: 'proton.me', rpId: 'proton.me', rpName: 'Proton', userName: 'deniz@proton.me', userDisplayName: 'Deniz', createTime: 1720000000 }],
                },
                extraFields: [],
              },
            },
          ],
        },
      },
    };
    return { pair, cid, json };
  }

  it.each([false, true])('passkey içeriğini (MessagePack, bayt dizisi=%s) çözer ve imza atar', async (asByteArray) => {
    const { pair, cid, json } = await protonExport(asByteArray);
    const [e] = parseImportText(JSON.stringify(json));
    expect(e).toMatchObject({ title: 'Proton', username: 'deniz@proton.me', urls: ['https://proton.me'], tags: ['Kişisel'] });
    const pk = e!.passkeys![0]!;
    expect(pk).toMatchObject({ rpId: 'proton.me', rpName: 'Proton', userName: 'deniz@proton.me', userDisplayName: 'Deniz', createdAt: new Date(1720000000_000).toISOString() });
    expect(fromB64url(pk.credentialId)).toEqual(cid);
    expect(new TextDecoder().decode(fromB64url(pk.userHandle))).toBe('proton-user');
    await expectSigns(pk, pair.publicKey);
  });

  it('ZIP içindeki data.json okunur (sıkıştırılmış)', async () => {
    const { pair, json } = await protonExport(false);
    const zip = await makeZip([['Proton Pass/data.json', enc.encode(JSON.stringify(json))]], true);
    const [e] = await parseImportFile(zip);
    await expectSigns(e!.passkeys![0]!, pair.publicKey);
  });
});

/* ------------------------------------------------------------ 1PUX */

/** Builds a ZIP with stored or deflated entries. */
async function makeZip(files: [string, Uint8Array][], deflate: boolean): Promise<Uint8Array> {
  const parts: number[] = [];
  const central: number[] = [];
  const u16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];
  const u32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
  for (const [name, data] of files) {
    const body = deflate
      ? new Uint8Array(await new Response(new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
      : data;
    const nameB = [...enc.encode(name)];
    const offset = parts.length;
    const common = [...u16(20), ...u16(0), ...u16(deflate ? 8 : 0), ...u16(0), ...u16(0), ...u32(0), ...u32(body.length), ...u32(data.length), ...u16(nameB.length), ...u16(0)];
    parts.push(...u32(0x04034b50), ...common, ...nameB, ...body);
    central.push(...u32(0x02014b50), ...u16(20), ...common, ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...nameB);
  }
  const cdOffset = parts.length;
  return new Uint8Array([...parts, ...central, ...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(central.length), ...u32(cdOffset), ...u16(0)]);
}

describe('1Password 1PUX', () => {
  it('ZIP içindeki export.data’dan girişleri, bölüm alanlarını ve TOTP’yi getirir', async () => {
    const data = {
      accounts: [
        {
          attrs: { name: 'Ali' },
          vaults: [
            {
              attrs: { name: 'Private' },
              items: [
                {
                  uuid: 'a',
                  favIndex: 1,
                  state: 'active',
                  categoryUuid: '001',
                  overview: { title: 'Example', url: 'https://example.com', urls: [{ url: 'https://example.com' }, { url: 'https://app.example.com' }], tags: ['iş'] },
                  details: {
                    loginFields: [
                      { value: 'ali', designation: 'username', name: 'username', fieldType: 'T' },
                      { value: 's3cret', designation: 'password', name: 'password', fieldType: 'P' },
                    ],
                    notesPlain: 'not',
                    sections: [
                      {
                        title: '',
                        fields: [
                          { title: 'one-time password', id: 'TOTP_x', value: { totp: 'otpauth://totp/Example:ali?secret=JBSWY3DPEHPK3PXP' } },
                          { title: 'Recovery code', id: 'r', value: { concealed: 'abc-def' } },
                          { title: 'expiry', id: 'e', value: { monthYear: 203004 } },
                        ],
                      },
                    ],
                  },
                },
                { uuid: 'b', trashed: true, overview: { title: 'gone' }, details: {} },
              ],
            },
          ],
        },
      ],
    };
    const zip = await makeZip([['export.attributes', enc.encode('{}')], ['export.data', enc.encode(JSON.stringify(data))]], false);
    const out = await parseImportFile(zip);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({
      title: 'Example',
      username: 'ali',
      password: 's3cret',
      urls: ['https://example.com', 'https://app.example.com'],
      notes: 'not',
      tags: ['Private', 'iş'],
      favorite: true,
      totp: { secret: 'JBSWY3DPEHPK3PXP' },
      customFields: [
        { name: 'Recovery code', value: 'abc-def', hidden: true },
        { name: 'expiry', value: '04/2030', hidden: false },
      ],
    });
  });

  it('metin dosyaları parseImportFile ile de okunur', async () => {
    const out = await parseImportFile(enc.encode('name,url,username,password\nA,https://a.com,u,p'));
    expect(out[0]).toMatchObject({ title: 'A', username: 'u', password: 'p' });
  });
});

describe('saf JS DEFLATE (DecompressionStream olmayan mobil için)', () => {
  it('CompressionStream çıktısını aynen açar', async () => {
    const { inflateRawJs } = await import('../../src/core/formats');
    const text = enc.encode(JSON.stringify({ a: 'x'.repeat(5000), b: Array.from({ length: 400 }, (_, i) => `satır ${i} ğüşiöç`) }));
    for (const input of [text, crypto.getRandomValues(new Uint8Array(3000)), new Uint8Array()]) {
      const z = new Uint8Array(await new Response(new Blob([input as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
      expect(inflateRawJs(z)).toEqual(input);
    }
  });
});
