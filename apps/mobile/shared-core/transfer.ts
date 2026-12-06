/**
 * Kasa içe ve dışa aktarma yardımcıları (CSV, JSON, XML ve ZIP).
 * Bitwarden, 1Password (CSV, 1PUX), LastPass, Proton Pass, KeePassXC (XML, .passkey), FIDO CXF,
 * Chrome, Edge, Firefox ve Open Password formatlarını destekler.
 * Kartlar, kimlikler ve SSH anahtarları özel alanlı kayıt olarak; Bitwarden, Proton Pass, KeePassXC
 * ve CXF passkey'leri özel anahtarlarıyla passkey olarak gelir.
 */

import {
  asBytes,
  child,
  childrenNamed,
  decodeB64,
  decodeMsgpack,
  derToPem,
  isP256Pkcs8,
  isZip,
  p256Pkcs8,
  parseXml,
  pemToDer,
  readZip,
  toB64url,
  type MsgValue,
  type XmlNode,
} from './formats';
import { parseTotpInput } from './totp';
import type { CustomField, PasskeyCredential, TotpConfig, VaultEntry, VaultEntryInput } from './types';
import { emptyEntryInput } from './vault';

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

/** Gizli tutulması gereken alanlar (kart numarası, CVV, kimlik numaraları, özel anahtarlar). */
const SECRET = /number|code|cvv|cvc|pin|ssn|social|passport|license|licence|private|verification|password|secret/i;

/** Boş olmayan değerlerden özel alan listesi kurar. */
function fields(pairs: readonly (readonly [string, unknown])[]): CustomField[] {
  const out: CustomField[] = [];
  for (const [name, raw] of pairs) {
    const value = str(raw).trim();
    if (value) out.push({ name, value, hidden: SECRET.test(name) });
  }
  return out;
}

/** "cardholderName" → "Cardholder name" */
function humanize(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Standart ya da URL alfabeli base64'ü padding'siz base64url'e çevirir. */
function toB64urlText(s: string): string {
  return s.trim().replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Bitwarden credentialId: "b64.<base64url>" ya da GUID (16 bayt, onaltılık sırayla). */
function bitwardenCredentialId(id: string): string | undefined {
  if (id.startsWith('b64.')) return toB64urlText(id.slice(4)) || undefined;
  const hex = id.replace(/-/g, '');
  if (!/^[0-9a-fA-F]{32}$/.test(hex)) return undefined;
  let bin = '';
  for (let i = 0; i < 32; i += 2) bin += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Bitwarden'ın fido2Credentials listesi → kasadaki passkey'ler (yalnızca ES256 / P-256). */
function fromBitwardenPasskeys(list: unknown, fallbackUser: string): PasskeyCredential[] {
  if (!Array.isArray(list)) return [];
  const out: PasskeyCredential[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const c = raw as Record<string, unknown>;
    if (str(c['keyAlgorithm']).toUpperCase() !== 'ECDSA' || str(c['keyCurve']).toUpperCase() !== 'P-256') continue;
    const credentialId = bitwardenCredentialId(str(c['credentialId']));
    const privateKey = toB64urlText(str(c['keyValue']));
    const rpId = str(c['rpId']).trim();
    if (!credentialId || !privateKey || !rpId) continue;
    const userName = str(c['userName']) || fallbackUser;
    out.push({
      credentialId,
      rpId,
      rpName: str(c['rpName']) || rpId,
      userHandle: toB64urlText(str(c['userHandle'])),
      userName,
      userDisplayName: str(c['userDisplayName']) || userName,
      privateKey,
      alg: -7,
      createdAt: str(c['creationDate']) || new Date().toISOString(),
    });
  }
  return out;
}

/** Bitwarden'ın şifresiz JSON dışa aktarımı: giriş, not, kart, kimlik ve SSH anahtarı. */
function fromBitwardenJson(obj: Record<string, unknown>): VaultEntryInput[] {
  if (obj['encrypted'] === true) {
    throw new Error('Şifreli Bitwarden dışa aktarımı okunamaz; lütfen şifresiz ".json" olarak dışa aktarın.');
  }
  const folders = new Map<string, string>();
  for (const f of Array.isArray(obj['folders']) ? obj['folders'] : []) {
    const r = f as Record<string, unknown>;
    if (r && str(r['id']) && str(r['name']).trim()) folders.set(str(r['id']), str(r['name']).trim());
  }
  const out: VaultEntryInput[] = [];
  for (const item of Array.isArray(obj['items']) ? obj['items'] : []) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    if (r['deletedDate']) continue; // çöp kutusundakiler
    const type = Number(r['type']);
    const login = (r['login'] ?? null) as Record<string, unknown> | null;
    const card = (r['card'] ?? null) as Record<string, unknown> | null;
    const id = (r['identity'] ?? null) as Record<string, unknown> | null;
    const ssh = (r['sshKey'] ?? null) as Record<string, unknown> | null;
    const title = str(r['name']).trim();
    const folder = folders.get(str(r['folderId']));

    const custom: CustomField[] = [];
    for (const f of Array.isArray(r['fields']) ? r['fields'] : []) {
      const fr = f as Record<string, unknown>;
      if (!fr || Number(fr['type']) === 3) continue; // "linked" alanların değeri yok
      const name = str(fr['name']).trim();
      const value = str(fr['value']);
      if (name || value) custom.push({ name: name || 'Field', value, hidden: Number(fr['type']) === 1 });
    }

    let username = str(login?.['username']);
    let email = '';
    const urls = Array.isArray(login?.['uris'])
      ? (login['uris'] as Array<Record<string, unknown>>).map((u) => str(u?.['uri'])).filter(Boolean)
      : [];
    if (type === 3 && card) {
      const month = str(card['expMonth']).padStart(2, '0');
      const year = str(card['expYear']);
      custom.unshift(
        ...fields([
          ['Cardholder name', card['cardholderName']],
          ['Brand', card['brand']],
          ['Card number', card['number']],
          ['Expiry', year ? `${month === '00' ? '' : `${month}/`}${year}` : ''],
          ['Security code', card['code']],
        ]),
      );
    }
    if (type === 4 && id) {
      email = str(id['email']);
      username = username || str(id['username']);
      const address = [id['address1'], id['address2'], id['address3']].map(str).filter(Boolean).join('\n');
      custom.unshift(
        ...fields([
          ['Title', id['title']],
          ['First name', id['firstName']],
          ['Middle name', id['middleName']],
          ['Last name', id['lastName']],
          ['Company', id['company']],
          ['Email', id['email']],
          ['Phone', id['phone']],
          ['Address', address],
          ['City', id['city']],
          ['State', id['state']],
          ['Postal code', id['postalCode']],
          ['Country', id['country']],
          ['Social security number', id['ssn']],
          ['Passport number', id['passportNumber']],
          ['License number', id['licenseNumber']],
        ]),
      );
    }
    if (type === 5 && ssh) {
      custom.unshift(...fields([['Private key', ssh['privateKey']], ['Public key', ssh['publicKey']], ['Fingerprint', ssh['keyFingerprint']]]));
    }

    const password = str(login?.['password']);
    const notes = str(r['notes']);
    const totp = tryParseTotp(login?.['totp']);
    const passkeys = fromBitwardenPasskeys(login?.['fido2Credentials'], username);
    if (!title && !username && !password && urls.length === 0 && !notes && custom.length === 0) continue;
    out.push({
      ...emptyEntryInput(),
      title: title || urls[0] || username || 'İsimsiz',
      username,
      ...(email ? { email } : {}),
      password,
      urls,
      notes,
      tags: folder ? [folder] : [],
      customFields: custom,
      favorite: Boolean(r['favorite']),
      ...(totp ? { totp } : {}),
      ...(passkeys.length ? { passkeys } : {}),
    });
  }
  return out;
}

/** LastPass güvenli notları ("NoteType:Credit Card\nNumber:…") alan alan ayrılır. */
function fromLastPassNote(extra: string): { notes: string; custom: CustomField[] } | undefined {
  if (!extra.startsWith('NoteType:')) return undefined;
  const custom: CustomField[] = [];
  const rest: string[] = [];
  let inNotes = false;
  for (const line of extra.split(/\r?\n/)) {
    if (inNotes) {
      rest.push(line);
      continue;
    }
    const m = /^([^:]+):(.*)$/.exec(line);
    if (!m) {
      rest.push(line);
      continue;
    }
    const [, key, value] = m as unknown as [string, string, string];
    if (key === 'Notes') {
      inNotes = true;
      if (value) rest.push(value);
    } else if (key === 'NoteType') {
      if (value.trim()) custom.push({ name: 'Type', value: value.trim(), hidden: false });
    } else if (value.trim()) {
      custom.push({ name: key.trim(), value: value.trim(), hidden: SECRET.test(key) });
    }
  }
  return { notes: rest.join('\n').trim(), custom };
}

function csvCell(v: string): string {
  if (/[",\r\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

function tryParseTotp(raw: unknown): TotpConfig | undefined {
  if (typeof raw !== 'string' || !raw.trim()) return undefined;
  try {
    return parseTotpInput(raw);
  } catch {
    return undefined;
  }
}

export function exportVaultCsv(entries: readonly VaultEntry[]): string {
  const header = 'name,url,username,password,note';
  const rows = entries.map((e) =>
    [e.title, e.urls[0] ?? '', e.username, e.password, e.notes].map(csvCell).join(','),
  );
  return [header, ...rows].join('\r\n');
}

export function exportVaultJson(entries: readonly VaultEntry[]): string {
  return JSON.stringify(
    {
      format: 'open-password-export',
      version: 1,
      exportedAt: new Date().toISOString(),
      entries: entries.map((e) => ({
        title: e.title,
        username: e.username,
        password: e.password,
        urls: e.urls,
        notes: e.notes,
        totp: e.totp,
        tags: e.tags,
        customFields: e.customFields,
        favorite: e.favorite,
      })),
    },
    null,
    2,
  );
}

/** RFC-4180 CSV ayrıştırıcısı (tırnak içi virgül ve yeni satırları korur). */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const clean = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function fromProtonPassJson(obj: Record<string, unknown>): VaultEntryInput[] {
  if (obj['encrypted'] === true) {
    throw new Error('Şifreli Proton Pass dışa aktarımı okunamaz; lütfen "Şifresiz JSON" veya "CSV" olarak dışa aktarın.');
  }
  const vaults = obj['vaults'] as Record<string, Record<string, unknown>> | undefined;
  if (!vaults || typeof vaults !== 'object') return [];

  const out: VaultEntryInput[] = [];
  for (const vault of Object.values(vaults)) {
    if (!vault || typeof vault !== 'object') continue;
    const vaultName = typeof vault['name'] === 'string' ? vault['name'].trim() : '';
    const items = Array.isArray(vault['items']) ? vault['items'] : [];
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const it = item as Record<string, unknown>;
      if (it['state'] === 2) continue; // çöp kutusundaki öğeler
      const data = it['data'] as Record<string, unknown> | undefined;
      if (!data || typeof data !== 'object') continue;
      const type = String(data['type'] ?? '');
      if (type === 'alias') continue; // takma adlar Proton'da kalır; adresleri girişlerde zaten var

      const meta = (data['metadata'] ?? {}) as Record<string, unknown>;
      const content = (data['content'] ?? {}) as Record<string, unknown>;
      const title = String(meta['name'] ?? '').trim();
      const notes = String(meta['note'] ?? '');
      const isLogin = type === 'login';
      const username = isLogin ? String(content['itemUsername'] ?? '').trim() || String(content['itemEmail'] ?? '').trim() : '';
      const password = isLogin || type === 'wifi' ? String(content['password'] ?? '') : '';
      const urls = isLogin && Array.isArray(content['urls']) ? content['urls'].map(String).filter(Boolean) : [];
      const totp = isLogin ? tryParseTotp(content['totpUri']) : undefined;
      const passkeys = isLogin
        ? list(content['passkeys']).map((p) => protonPasskey(p, username)).filter((p): p is PasskeyCredential => !!p)
        : [];

      // kart, kimlik, Wi-Fi, SSH anahtarı ve özel öğeler: içerikteki her dolu alan bir özel alan olur
      const custom: CustomField[] = [];
      if (!isLogin && type !== 'note') {
        const pairs: [string, unknown][] = [];
        const walk = (o: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(o)) {
            if (k === 'password' && type === 'wifi') continue;
            if (typeof v === 'string' || typeof v === 'number') pairs.push([humanize(k), v]);
            else if (Array.isArray(v)) for (const x of v) if (x && typeof x === 'object') walk(x as Record<string, unknown>);
          }
        };
        walk(content);
        custom.push(...fields(pairs));
      }
      for (const f of Array.isArray(data['extraFields']) ? data['extraFields'] : []) {
        const fr = f as Record<string, unknown>;
        const value = str((fr?.['data'] as Record<string, unknown> | undefined)?.['content']);
        if (!value) continue;
        custom.push({ name: str(fr['fieldName']) || 'Field', value, hidden: fr['type'] === 'hidden' || fr['type'] === 'totp' });
      }

      if (!title && !username && !password && urls.length === 0 && !notes && custom.length === 0 && !passkeys.length) continue;
      out.push({
        ...emptyEntryInput(),
        title: title || urls[0] || username || 'İsimsiz',
        username,
        password,
        urls: passkeyUrls(urls, passkeys),
        notes,
        tags: vaultName ? [vaultName] : [],
        customFields: custom,
        favorite: Boolean(it['pinned']),
        ...(totp ? { totp } : {}),
        ...(passkeys.length ? { passkeys } : {}),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Passkey yardımcıları (tüm kaynaklar için ortak)
// ---------------------------------------------------------------------------

/** Base64/base64url kimliği padding'siz base64url'e çevirir; çözülemezse undefined. */
function normB64url(s: string): string | undefined {
  const b = decodeB64(s);
  return b && b.length ? toB64url(b) : undefined;
}

/** Ortak passkey kurucusu: yalnızca P-256 PKCS#8 anahtarları kabul edilir (Open Password ES256 imzalar). */
function makePasskey(p: {
  credentialId: string | undefined;
  rpId: string;
  rpName?: string;
  userHandle?: string;
  userName: string;
  userDisplayName?: string;
  pkcs8: Uint8Array | undefined;
  createdAt?: string;
}): PasskeyCredential | undefined {
  const rpId = p.rpId.trim().toLowerCase();
  if (!p.credentialId || !rpId || !p.pkcs8 || !isP256Pkcs8(p.pkcs8)) return undefined;
  return {
    credentialId: p.credentialId,
    rpId,
    rpName: p.rpName || rpId,
    userHandle: p.userHandle ?? '',
    userName: p.userName,
    userDisplayName: p.userDisplayName || p.userName,
    privateKey: toB64url(p.pkcs8),
    alg: -7,
    createdAt: p.createdAt || new Date().toISOString(),
  };
}

/** Passkey'i olan ama adresi olmayan kayıtlar için site adresi (otomatik doldurma eşleşsin diye). */
function passkeyUrls(urls: string[], passkeys: readonly PasskeyCredential[]): string[] {
  if (urls.length) return urls;
  return [...new Set(passkeys.map((p) => `https://${p.rpId}`))];
}

function totpFromParts(secret: string, o: { issuer?: string; username?: string; algorithm?: string; digits?: number; period?: number }): TotpConfig | undefined {
  if (!secret.trim()) return undefined;
  const q = new URLSearchParams({ secret: secret.replace(/\s+/g, '') });
  if (o.issuer) q.set('issuer', o.issuer);
  if (o.algorithm) q.set('algorithm', o.algorithm.toUpperCase());
  if (o.digits) q.set('digits', String(o.digits));
  if (o.period) q.set('period', String(o.period));
  const label = encodeURIComponent([o.issuer, o.username].filter(Boolean).join(':') || 'OTP');
  return tryParseTotp(`otpauth://totp/${label}?${q.toString()}`);
}

// ---------------------------------------------------------------------------
// FIDO Credential Exchange Format (CXF 1.0) — Apple, Bitwarden, 1Password, Dashlane… dışa aktarımları
// ---------------------------------------------------------------------------

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : undefined);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** CXF EditableField → değer (her zaman dizgi). */
const ef = (v: unknown): string => str(rec(v)?.['value']);

/** Bir CXF kimlik bilgisinin EditableField üyelerini özel alana çevirir. */
function cxfFields(c: Rec, skip: readonly string[] = []): CustomField[] {
  const out: CustomField[] = [];
  for (const [k, v] of Object.entries(c)) {
    if (k === 'type' || skip.includes(k)) continue;
    const f = rec(v);
    if (!f || !('value' in f)) continue;
    const value = ef(f).trim();
    if (!value) continue;
    out.push({ name: str(f['label']) || humanize(k), value, hidden: f['fieldType'] === 'concealed-string' || SECRET.test(k) });
  }
  return out;
}

function isCxf(obj: Rec): boolean {
  return list(obj['accounts']).some((a) => Array.isArray(rec(a)?.['items'])) && ('exporterRpId' in obj || 'version' in obj);
}

function fromCxf(obj: Rec): VaultEntryInput[] {
  const out: VaultEntryInput[] = [];
  for (const acc of list(obj['accounts'])) {
    const a = rec(acc);
    if (!a) continue;
    // koleksiyonlar (iç içe olabilir) → etiket
    const tagsOf = new Map<string, string[]>();
    const walk = (cols: unknown) => {
      for (const col of list(cols)) {
        const c = rec(col);
        if (!c) continue;
        const title = str(c['title']).trim();
        for (const li of list(c['items'])) {
          const id = str(rec(li)?.['item']);
          if (id && title) tagsOf.set(id, [...(tagsOf.get(id) ?? []), title]);
        }
        walk(c['subCollections']);
      }
    };
    walk(a['collections']);

    for (const raw of list(a['items'])) {
      const it = rec(raw);
      if (!it) continue;
      const created = Number(it['creationAt']);
      const createdAt = Number.isFinite(created) && created > 0 ? new Date(created * 1000).toISOString() : undefined;
      let username = '';
      let password = '';
      let email = '';
      const notes: string[] = [];
      const custom: CustomField[] = [];
      const passkeys: PasskeyCredential[] = [];
      let totp: TotpConfig | undefined;
      for (const cr of list(it['credentials'])) {
        const c = rec(cr);
        if (!c) continue;
        switch (str(c['type'])) {
          case 'basic-auth': {
            const u = rec(c['username']);
            username = username || ef(u);
            if (u?.['fieldType'] === 'email') email = ef(u);
            password = password || ef(c['password']);
            break;
          }
          case 'passkey': {
            const pk = makePasskey({
              credentialId: normB64url(str(c['credentialId'])),
              rpId: str(c['rpId']),
              userHandle: normB64url(str(c['userHandle'])) ?? '',
              userName: str(c['username'] ?? c['userName']),
              userDisplayName: str(c['userDisplayName']),
              pkcs8: decodeB64(str(c['key'])),
              ...(createdAt ? { createdAt } : {}),
            });
            if (pk) passkeys.push(pk);
            break;
          }
          case 'totp': {
            const t = totpFromParts(str(c['secret']), {
              issuer: str(c['issuer']),
              username: str(c['username']),
              algorithm: str(c['algorithm']) || 'sha1',
              digits: Number(c['digits']) || 6,
              period: Number(c['period']) || 30,
            });
            if (t && !totp) totp = t;
            else if (t) custom.push({ name: 'TOTP', value: str(c['secret']), hidden: true });
            break;
          }
          case 'note':
            if (ef(c['content'])) notes.push(ef(c['content']));
            break;
          case 'generated-password':
            if (!password) password = str(c['password']);
            else if (str(c['password'])) custom.push({ name: 'Generated password', value: str(c['password']), hidden: true });
            break;
          case 'custom-fields':
            for (const f of list(c['fields'])) {
              const fr = rec(f);
              const value = ef(fr).trim();
              if (fr && value) custom.push({ name: str(fr['label']) || str(c['label']) || 'Field', value, hidden: fr['fieldType'] === 'concealed-string' });
            }
            break;
          case 'ssh-key': {
            const der = decodeB64(str(c['privateKey']));
            custom.push(
              ...fields([
                ['Key type', c['keyType']],
                ['Private key', der ? derToPem(der) : ''],
                ['Comment', c['keyComment']],
              ]),
              ...cxfFields(c, ['keyType', 'privateKey', 'keyComment']),
            );
            break;
          }
          case 'file':
          case 'item-reference':
            break; // ekler aktarım protokolüyle ayrıca gelir; bağlantılar kasada karşılıksız
          default:
            custom.push(...cxfFields(c));
        }
      }
      const scope = rec(it['scope']);
      const urls = passkeyUrls(list(scope?.['urls']).map(str).filter(Boolean), passkeys);
      const title = str(it['title']).trim();
      if (!title && !username && !password && !urls.length && !notes.length && !custom.length && !passkeys.length) continue;
      const tags = [...(tagsOf.get(str(it['id'])) ?? []), ...list(it['tags']).map(str).filter(Boolean)];
      out.push({
        ...emptyEntryInput(),
        title: title || urls[0] || username || 'İsimsiz',
        username,
        ...(email && email !== username ? { email } : {}),
        password,
        urls,
        notes: notes.join('\n\n'),
        tags: [...new Set(tags)],
        customFields: custom,
        favorite: it['favorite'] === true,
        ...(totp ? { totp } : {}),
        ...(passkeys.length ? { passkeys } : {}),
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// KeePassXC: KPEX_PASSKEY_* nitelikleri (XML dışa aktarımı) ve .passkey dosyası
// ---------------------------------------------------------------------------

function keepassPasskey(attr: (k: string) => string, fallbackUser: string, createdAt?: string): PasskeyCredential | undefined {
  const pem = attr('KPEX_PASSKEY_PRIVATE_KEY_PEM');
  if (!pem) return undefined;
  const userName = attr('KPXC_PASSKEY_USERNAME') || attr('KPEX_PASSKEY_USERNAME') || fallbackUser;
  return makePasskey({
    credentialId: normB64url(attr('KPEX_PASSKEY_GENERATED_USER_ID') || attr('KPEX_PASSKEY_CREDENTIAL_ID')),
    rpId: attr('KPEX_PASSKEY_RELYING_PARTY'),
    userHandle: normB64url(attr('KPEX_PASSKEY_USER_HANDLE')) ?? '',
    userName,
    pkcs8: pemToDer(pem),
    ...(createdAt ? { createdAt } : {}),
  });
}

/** KeePassXC "Passkey'i dışa aktar" ile yazılan tek passkey'lik JSON. */
function isKeePassXcPasskeyFile(obj: Rec): boolean {
  return typeof obj['relyingParty'] === 'string' && typeof obj['privateKey'] === 'string' && 'credentialId' in obj;
}

function fromKeePassXcPasskeyFile(obj: Rec): VaultEntryInput[] {
  const map: Record<string, string> = {
    KPEX_PASSKEY_PRIVATE_KEY_PEM: str(obj['privateKey']),
    KPEX_PASSKEY_CREDENTIAL_ID: str(obj['credentialId']),
    KPEX_PASSKEY_RELYING_PARTY: str(obj['relyingParty']),
    KPEX_PASSKEY_USER_HANDLE: str(obj['userHandle']),
    KPEX_PASSKEY_USERNAME: str(obj['username']),
  };
  const pk = keepassPasskey((k) => map[k] ?? '', '');
  if (!pk) throw new Error('Passkey dosyası okunamadı (yalnızca ES256 / P-256 passkey’ler desteklenir).');
  const url = str(obj['url']).trim();
  return [{ ...emptyEntryInput(), title: pk.rpId, username: pk.userName, urls: url ? [url] : [`https://${pk.rpId}`], passkeys: [pk] }];
}

/** KeePass 2 / KeePassXC şifresiz XML dışa aktarımı. */
function fromKeePassXml(text: string): VaultEntryInput[] {
  const doc = parseXml(text);
  const file = child(doc, 'KeePassFile');
  if (!file) throw new Error('XML bir KeePass dışa aktarımı değil.');
  if (/\sProtected\s*=\s*["']True["']/i.test(text)) {
    throw new Error('Bu XML korumalı (şifreli) alanlar içeriyor; KeePassXC’de "Veritabanı › Dışa aktar › XML" ile yeniden dışa aktarın.');
  }
  const recycle = (child(child(file, 'Meta'), 'RecycleBinUUID')?.text ?? '').trim();
  const out: VaultEntryInput[] = [];
  const STD = new Set(['Title', 'UserName', 'Password', 'URL', 'Notes', 'otp']);

  const visit = (g: XmlNode, path: string[], isRoot: boolean) => {
    const uuid = (child(g, 'UUID')?.text ?? '').trim();
    if (recycle && uuid === recycle && recycle !== 'AAAAAAAAAAAAAAAAAAAAAA==') return;
    const name = (child(g, 'Name')?.text ?? '').trim();
    const here = isRoot || !name ? path : [...path, name];
    for (const e of childrenNamed(g, 'Entry')) {
      const attrs = new Map<string, string>();
      for (const s of childrenNamed(e, 'String')) attrs.set((child(s, 'Key')?.text ?? '').trim(), child(s, 'Value')?.text ?? '');
      const attr = (k: string) => (attrs.get(k) ?? '').trim();
      const created = (child(child(e, 'Times'), 'CreationTime')?.text ?? '').trim();
      const createdAt = /^\d{4}-/.test(created) ? created : undefined;
      const username = attr('UserName');
      const passkey = keepassPasskey(attr, username, createdAt);
      const passkeys = passkey ? [passkey] : [];
      const urls = passkeyUrls(
        [attr('URL'), ...[...attrs.keys()].filter((k) => /^KP2A_URL/.test(k)).map(attr)].filter(Boolean),
        passkeys,
      );
      const totp =
        tryParseTotp(attr('otp')) ??
        (attr('TimeOtp-Secret-Base32')
          ? totpFromParts(attr('TimeOtp-Secret-Base32'), {
              algorithm: attr('TimeOtp-Algorithm').replace(/^HMAC-/i, '') || 'SHA1',
              digits: Number(attr('TimeOtp-Length')) || 6,
              period: Number(attr('TimeOtp-Period')) || 30,
            })
          : undefined);
      const custom: CustomField[] = [];
      for (const [k, v] of attrs) {
        if (STD.has(k) || k.startsWith('KPEX_PASSKEY') || k.startsWith('KPXC_PASSKEY') || k.startsWith('TimeOtp-') || /^KP2A_URL/.test(k)) continue;
        if (v.trim()) custom.push({ name: k, value: v, hidden: SECRET.test(k) });
      }
      const title = attr('Title');
      const password = attrs.get('Password') ?? '';
      const notes = attrs.get('Notes') ?? '';
      if (!title && !username && !password && !urls.length && !notes && !custom.length && !passkeys.length) continue;
      const tags = [
        ...here.slice(-1),
        ...(child(e, 'Tags')?.text ?? '').split(/[;,]/).map((t) => t.trim()).filter((t) => t && !(passkey && t === 'Passkey')),
      ];
      out.push({
        ...emptyEntryInput(),
        title: title || urls[0] || username || 'İsimsiz',
        username,
        password,
        urls,
        notes,
        tags: [...new Set(tags)],
        customFields: custom,
        ...(totp ? { totp } : {}),
        ...(passkeys.length ? { passkeys } : {}),
      });
    }
    for (const sub of childrenNamed(g, 'Group')) visit(sub, here, false);
  };
  for (const g of childrenNamed(child(file, 'Root'), 'Group')) visit(g, [], true);
  return out;
}

// ---------------------------------------------------------------------------
// Proton Pass passkey'leri: `content` = base64(MessagePack{ v: 1, c: MessagePack(ProtonPassKey) })
// ProtonPassKey.key.par, COSE anahtar parametrelerini taşır (-1 eğri, -2 x, -3 y, -4 d).
// Kaynak: github.com/protonpass/proton-pass-common, src/passkey/passkey_handling.rs ve protonpasskey.rs
// ---------------------------------------------------------------------------

/** Proton'un serde etiketli değerleri { t: "…", c: … } biçiminde gelir; içeriği açar. */
function untag(v: MsgValue | undefined): MsgValue | undefined {
  const o = v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array) ? (v as { [k: string]: MsgValue }) : undefined;
  return o && 't' in o && 'c' in o ? o['c'] : v;
}

function protonPasskey(raw: unknown, fallbackUser: string): PasskeyCredential | undefined {
  const p = rec(raw);
  const content = p && decodeB64(str(p['content']));
  if (!p || !content) return undefined;
  let inner: { [k: string]: MsgValue };
  try {
    const outer = decodeMsgpack(content) as { [k: string]: MsgValue };
    if (Number(outer['v']) !== 1) return undefined;
    const c = asBytes(outer['c']);
    if (!c) return undefined;
    inner = decodeMsgpack(c) as { [k: string]: MsgValue };
  } catch {
    return undefined;
  }
  const key = (inner['key'] ?? {}) as { [k: string]: MsgValue };
  const kty = String(untag(key['kty']) ?? '').toUpperCase();
  if (kty && kty !== 'EC2' && kty !== '2') return undefined;
  const params = new Map<number, MsgValue | undefined>();
  for (const pair of Array.isArray(key['par']) ? key['par'] : []) {
    if (!Array.isArray(pair) || pair.length !== 2) continue;
    const label = Number(untag(pair[0]));
    if (Number.isInteger(label)) params.set(label, untag(pair[1]));
  }
  const crv = params.get(-1);
  if (crv !== undefined && !/^(1|P[_-]?256)$/i.test(String(crv))) return undefined;
  const d = asBytes(params.get(-4));
  if (!d || d.length !== 32) return undefined;
  const pkcs8 = p256Pkcs8(d, asBytes(params.get(-2)), asBytes(params.get(-3)));
  const cid = asBytes(inner['cid']);
  const uhd = asBytes(inner['uhd']);
  const userName = str(untag(inner['un'])) || str(p['userName']) || fallbackUser;
  const created = Number(p['createTime']);
  return makePasskey({
    credentialId: cid?.length ? toB64url(cid) : normB64url(str(p['credentialId'])),
    rpId: str(inner['rid']) || str(p['rpId']) || str(p['domain']),
    rpName: str(p['rpName']),
    userHandle: uhd?.length ? toB64url(uhd) : (normB64url(str(p['userHandle'] || p['userId'])) ?? ''),
    userName,
    userDisplayName: str(untag(inner['udn'])) || str(p['userDisplayName']),
    pkcs8,
    ...(created > 0 ? { createdAt: new Date(created * 1000).toISOString() } : {}),
  });
}

// ---------------------------------------------------------------------------
// 1Password 1PUX (ZIP içindeki export.data). 1Password passkey'leri 1PUX'a koymaz;
// girişler, kartlar, kimlikler, notlar ve bölüm alanları gelir.
// ---------------------------------------------------------------------------

function onePuxValue(v: unknown): { value: string; hidden: boolean } | undefined {
  const o = rec(v);
  if (!o) return undefined;
  const [kind, raw] = Object.entries(o)[0] ?? [];
  if (!kind || raw === null || raw === undefined) return undefined;
  const hidden = ['concealed', 'creditCardNumber', 'sshKey', 'totp'].includes(kind);
  if (kind === 'date' && typeof raw === 'number') return { value: new Date(raw * 1000).toISOString().slice(0, 10), hidden };
  if (kind === 'monthYear' && typeof raw === 'number') {
    const s = String(raw);
    return { value: `${s.slice(4)}/${s.slice(0, 4)}`, hidden };
  }
  if (kind === 'sshKey') return { value: str(rec(raw)?.['privateKey']), hidden };
  if (kind === 'email') return { value: typeof raw === 'string' ? raw : str(rec(raw)?.['email_address']), hidden };
  if (kind === 'address' && rec(raw)) {
    const a = rec(raw)!;
    return { value: ['street', 'city', 'state', 'zip', 'country'].map((k) => str(a[k])).filter(Boolean).join(', '), hidden };
  }
  if (typeof raw === 'object') return undefined;
  return { value: str(raw), hidden };
}

function from1Pux(obj: Rec): VaultEntryInput[] {
  const out: VaultEntryInput[] = [];
  for (const acc of list(obj['accounts'])) {
    for (const vault of list(rec(acc)?.['vaults'])) {
      const vaultName = str(rec(rec(vault)?.['attrs'])?.['name']).trim();
      for (const raw of list(rec(vault)?.['items'])) {
        const it = rec(raw);
        if (!it || it['trashed'] === true || it['state'] === 'deleted') continue;
        const ov = rec(it['overview']) ?? {};
        const det = rec(it['details']) ?? {};
        let username = '';
        let password = str(det['password']);
        const custom: CustomField[] = [];
        let totp: TotpConfig | undefined;
        for (const f of list(det['loginFields'])) {
          const fr = rec(f);
          if (!fr) continue;
          const d = str(fr['designation']);
          if (d === 'username') username = username || str(fr['value']);
          else if (d === 'password') password = password || str(fr['value']);
        }
        for (const s of list(det['sections'])) {
          const sec = rec(s);
          for (const f of list(sec?.['fields'])) {
            const fr = rec(f);
            const v = onePuxValue(fr?.['value']);
            if (!fr || !v || !v.value.trim()) continue;
            if ('totp' in (rec(fr['value']) ?? {}) && !totp) {
              totp = tryParseTotp(v.value);
              if (totp) continue;
            }
            custom.push({ name: str(fr['title']) || humanize(str(fr['id'])) || 'Field', value: v.value, hidden: v.hidden || SECRET.test(str(fr['title'])) });
          }
        }
        const urls = [...new Set([str(ov['url']), ...list(ov['urls']).map((u) => str(rec(u)?.['url']))].filter(Boolean))];
        const title = str(ov['title']).trim();
        const notes = str(det['notesPlain']);
        if (!title && !username && !password && !urls.length && !notes && !custom.length) continue;
        const tags = [...(vaultName ? [vaultName] : []), ...list(ov['tags']).map(str).filter(Boolean)];
        out.push({
          ...emptyEntryInput(),
          title: title || urls[0] || username || 'İsimsiz',
          username,
          password,
          urls,
          notes,
          tags: [...new Set(tags)],
          customFields: custom,
          favorite: Number(it['favIndex']) > 0,
          ...(totp ? { totp } : {}),
        });
      }
    }
  }
  return out;
}

function fromJson(raw: unknown): VaultEntryInput[] {
  const obj = raw as Record<string, unknown>;
  const o = rec(raw);
  if (o && isCxf(o)) return fromCxf(o);
  if (o && Array.isArray(o['accounts']) && list(o['accounts']).some((a) => Array.isArray(rec(a)?.['vaults']))) return from1Pux(o);
  if (o && isKeePassXcPasskeyFile(o)) return fromKeePassXcPasskeyFile(o);
  if (obj && typeof obj === 'object' && !Array.isArray(obj) && 'vaults' in obj) {
    return fromProtonPassJson(obj);
  }
  if (
    obj &&
    typeof obj === 'object' &&
    !Array.isArray(obj) &&
    ('encrypted' in obj || 'folders' in obj || (Array.isArray(obj['items']) && obj['items'].some((i) => typeof (i as Record<string, unknown>)?.['type'] === 'number')))
  ) {
    return fromBitwardenJson(obj);
  }
  const rows = Array.isArray(raw)
    ? raw
    : Array.isArray(obj?.['entries'])
      ? obj['entries']
      : Array.isArray(obj?.['items'])
        ? obj['items']
        : null;
  if (!rows) throw new Error('JSON içinde kayıt listesi bulunamadı.');

  const out: VaultEntryInput[] = [];
  for (const item of rows) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const login = (r['login'] && typeof r['login'] === 'object' ? r['login'] : null) as Record<string, unknown> | null;
    const title = String(r['title'] ?? r['name'] ?? '').trim();
    const username = String(r['username'] ?? login?.['username'] ?? '');
    const password = String(r['password'] ?? login?.['password'] ?? '');
    const notes = String(r['notes'] ?? r['note'] ?? '');
    let urls: string[] = [];
    if (Array.isArray(r['urls'])) {
      urls = r['urls'].map(String).filter(Boolean);
    } else if (Array.isArray(login?.['uris'])) {
      urls = (login['uris'] as Array<Record<string, unknown>>).map((u) => String(u?.['uri'] ?? '')).filter(Boolean);
    } else if (typeof r['url'] === 'string' && r['url']) {
      urls = [r['url']];
    }
    const totpObj = r['totp'] && typeof r['totp'] === 'object' ? (r['totp'] as TotpConfig) : tryParseTotp(r['totp'] ?? login?.['totp']);
    if (!title && !username && !password && urls.length === 0) continue;
    out.push({
      ...emptyEntryInput(),
      title: title || urls[0] || username || 'İsimsiz',
      username,
      password,
      urls,
      notes,
      tags: Array.isArray(r['tags']) ? r['tags'].map(String).filter(Boolean) : [],
      favorite: Boolean(r['favorite']),
      ...(totpObj ? { totp: totpObj } : {}),
    });
  }
  return out;
}

export function parseImportText(text: string): VaultEntryInput[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return fromJson(JSON.parse(trimmed));
  }
  if (trimmed.startsWith('<')) return fromKeePassXml(trimmed);

  const rows = parseCsvRows(trimmed);
  if (rows.length < 2) return [];
  const header = rows[0]!.map((h) => h.trim().toLowerCase());
  const idx = (names: string[]): number => header.findIndex((h) => names.includes(h));

  const iTitle = idx(['name', 'title', 'login_name']);
  const iUrl = idx(['url', 'login_uri', 'uri', 'website']);
  const iUser = idx(['username', 'login_username', 'user']);
  const iEmail = idx(['email', 'e-mail']);
  const iPass = idx(['password', 'login_password', 'pass']);
  const iNote = idx(['note', 'notes', 'extra']);
  const iTotp = idx(['totp', 'login_totp', 'otpauth']);
  const iVault = idx(['vault', 'folder', 'grouping']);
  const iTags = idx(['tags']);
  const iFav = idx(['favorite', 'favourite', 'fav']);

  if (iUser === -1 && iEmail === -1 && iPass === -1 && iUrl === -1) {
    throw new Error('CSV başlık satırı tanınamadı (name, url, username, password bekleniyor).');
  }

  const out: VaultEntryInput[] = [];
  for (const r of rows.slice(1)) {
    const title = (iTitle >= 0 ? r[iTitle] : '')?.trim() ?? '';
    const urlRaw = (iUrl >= 0 ? r[iUrl] : '')?.trim() ?? '';
    // LastPass güvenli notlarının adresi "http://sn"dir; gerçek bir site değil
    const urls = urlRaw ? urlRaw.split(/[\s,]+/).filter((u) => u && u !== 'http://sn') : [];
    const userVal = (iUser >= 0 ? r[iUser] : '')?.trim() ?? '';
    const emailVal = (iEmail >= 0 ? r[iEmail] : '')?.trim() ?? '';
    const username = userVal || emailVal;
    const password = (iPass >= 0 ? r[iPass] : '') ?? '';
    const rawNotes = (iNote >= 0 ? r[iNote] : '') ?? '';
    const lp = fromLastPassNote(rawNotes);
    const notes = lp ? lp.notes : rawNotes;
    const totp = iTotp >= 0 ? tryParseTotp(r[iTotp]) : undefined;
    const vaultTag = (iVault >= 0 ? r[iVault] : '')?.trim() ?? '';
    const extraTags = iTags >= 0 ? (r[iTags] ?? '').split(/[,;]/).map((t) => t.trim()).filter(Boolean) : [];
    const tags = [...new Set([...(vaultTag ? [vaultTag] : []), ...extraTags])];
    const favorite = iFav >= 0 && /^(1|true|yes)$/i.test((r[iFav] ?? '').trim());
    if (!title && urls.length === 0 && !username && !password && !lp?.custom.length) continue;
    out.push({
      ...emptyEntryInput(),
      title: title || urls[0] || username || 'İsimsiz',
      username,
      password,
      urls,
      notes,
      tags,
      customFields: lp?.custom ?? [],
      favorite,
      ...(totp ? { totp } : {}),
    });
  }
  return out;
}

/**
 * Dosyayı türüne göre okur: ZIP (1Password 1PUX, Proton Pass ZIP), ya da metin (CSV, JSON, CXF, XML).
 * Metin tabanlı biçimler için `parseImportText` ile aynıdır.
 */
export async function parseImportFile(data: Uint8Array): Promise<VaultEntryInput[]> {
  if (isZip(data)) {
    const entries = readZip(data);
    const pick =
      entries.find((e) => /(^|\/)export\.data$/i.test(e.name)) ?? // 1PUX
      entries.find((e) => /(^|\/)data\.json$/i.test(e.name)) ?? // Proton Pass
      entries.find((e) => /\.json$/i.test(e.name) && !e.name.startsWith('__MACOSX'));
    if (!pick) throw new Error('ZIP içinde tanınan bir dışa aktarım dosyası yok (export.data ya da .json).');
    return parseImportText(new TextDecoder().decode(await pick.read()));
  }
  return parseImportText(new TextDecoder().decode(data));
}
