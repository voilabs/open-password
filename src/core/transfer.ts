/**
 * Kasa içe ve dışa aktarma yardımcıları (CSV ve JSON).
 * Proton Pass, Chrome, Edge, Bitwarden ve Open Password formatlarını destekler.
 */

import { parseTotpInput } from './totp';
import type { TotpConfig, VaultEntry, VaultEntryInput } from './types';
import { emptyEntryInput } from './vault';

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
      if (type !== 'login' && type !== 'note') continue;

      const meta = (data['metadata'] ?? {}) as Record<string, unknown>;
      const content = (data['content'] ?? {}) as Record<string, unknown>;
      const title = String(meta['name'] ?? '').trim();
      const notes = String(meta['note'] ?? '');
      const username = String(content['itemUsername'] ?? '').trim() || String(content['itemEmail'] ?? '').trim();
      const password = String(content['password'] ?? '');
      const urls = Array.isArray(content['urls']) ? content['urls'].map(String).filter(Boolean) : [];
      const totp = tryParseTotp(content['totpUri']);

      if (!title && !username && !password && urls.length === 0 && !notes) continue;
      out.push({
        ...emptyEntryInput(),
        title: title || urls[0] || username || 'İsimsiz',
        username,
        password,
        urls,
        notes,
        tags: vaultName ? [vaultName] : [],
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

  if (iUser === -1 && iEmail === -1 && iPass === -1 && iUrl === -1) {
    throw new Error('CSV başlık satırı tanınamadı (name, url, username, password bekleniyor).');
  }

  const out: VaultEntryInput[] = [];
  for (const r of rows.slice(1)) {
    const title = (iTitle >= 0 ? r[iTitle] : '')?.trim() ?? '';
    const urlRaw = (iUrl >= 0 ? r[iUrl] : '')?.trim() ?? '';
    const urls = urlRaw ? urlRaw.split(/[\s,]+/).filter(Boolean) : [];
    const userVal = (iUser >= 0 ? r[iUser] : '')?.trim() ?? '';
    const emailVal = (iEmail >= 0 ? r[iEmail] : '')?.trim() ?? '';
    const username = userVal || emailVal;
    const password = (iPass >= 0 ? r[iPass] : '') ?? '';
    const notes = (iNote >= 0 ? r[iNote] : '') ?? '';
    const totp = iTotp >= 0 ? tryParseTotp(r[iTotp]) : undefined;
    const vaultTag = (iVault >= 0 ? r[iVault] : '')?.trim() ?? '';
    if (!title && urls.length === 0 && !username && !password) continue;
    out.push({
      ...emptyEntryInput(),
      title: title || urls[0] || username || 'İsimsiz',
      username,
      password,
      urls,
      notes,
      tags: vaultTag ? [vaultTag] : [],
      ...(totp ? { totp } : {}),
    });
  }
  return out;
}
