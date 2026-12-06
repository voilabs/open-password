/**
 * Kasa içe ve dışa aktarma yardımcıları (CSV ve JSON).
 * Bitwarden, 1Password, LastPass, Proton Pass, Chrome, Edge, Firefox ve Open Password formatlarını destekler.
 * Kartlar, kimlikler ve SSH anahtarları özel alanlı kayıt olarak, Bitwarden passkey'leri passkey olarak gelir.
 */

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

      if (!title && !username && !password && urls.length === 0 && !notes && custom.length === 0) continue;
      out.push({
        ...emptyEntryInput(),
        title: title || urls[0] || username || 'İsimsiz',
        username,
        password,
        urls,
        notes,
        tags: vaultName ? [vaultName] : [],
        customFields: custom,
        favorite: Boolean(it['pinned']),
        ...(totp ? { totp } : {}),
      });
    }
  }
  return out;
}

function fromJson(raw: unknown): VaultEntryInput[] {
  const obj = raw as Record<string, unknown>;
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
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(obj?.['entries'])
      ? obj['entries']
      : Array.isArray(obj?.['items'])
        ? obj['items']
        : null;
  if (!list) throw new Error('JSON içinde kayıt listesi bulunamadı.');

  const out: VaultEntryInput[] = [];
  for (const item of list) {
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
