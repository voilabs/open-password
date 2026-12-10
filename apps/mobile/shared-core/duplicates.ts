/**
 * Duplicate logins: finding entries that hold the same account, and merging them into one.
 *
 * Two entries are the same login when they share a site (registrable domain of any of their URLs,
 * so "accounts.example.com" and "example.com" count as one site) and an identity (username or
 * e-mail, case-insensitive; an e-mail typed into the username field counts as that e-mail).
 * Nothing is merged here without the caller asking: findDuplicateGroups only reports.
 */

import type { CustomField, ISODateString, PasskeyCredential, PasswordHistoryItem, VaultEntry } from './types';
import { parseHost, registrableDomain, stripWww } from './url';

/** Registrable domains of an entry's URLs ("login.example.co.uk" → "example.co.uk"). */
export function entrySites(entry: Pick<VaultEntry, 'urls'>): string[] {
  const out = new Set<string>();
  for (const u of entry.urls) {
    const host = parseHost(u);
    if (host) out.add(registrableDomain(host));
  }
  return [...out];
}

/** Lower-cased, non-empty usernames / e-mails an entry signs in with. */
export function entryIdentities(entry: Pick<VaultEntry, 'username' | 'email'>): string[] {
  const out = new Set<string>();
  for (const v of [entry.username, entry.email ?? '']) {
    const id = v.trim().toLowerCase();
    if (id) out.add(id);
  }
  return [...out];
}

/**
 * Groups of live (not trashed) entries that hold the same login. Each group has two or more
 * entries, newest change first; groups come in a stable order (by the newest entry's title).
 */
export function findDuplicateGroups(entries: readonly VaultEntry[]): VaultEntry[][] {
  const live = entries.filter((e) => !e.deletedAt);
  const parent = live.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  const owner = new Map<string, number>();
  live.forEach((e, i) => {
    for (const site of entrySites(e)) {
      for (const id of entryIdentities(e)) {
        const key = `${site}\u0000${id}`;
        const j = owner.get(key);
        if (j === undefined) owner.set(key, i);
        else parent[find(i)] = find(j);
      }
    }
  });
  const groups = new Map<number, VaultEntry[]>();
  live.forEach((e, i) => {
    const r = find(i);
    groups.set(r, [...(groups.get(r) ?? []), e]);
  });
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => [...g].sort(byNewest))
    .sort((a, b) => a[0]!.title.localeCompare(b[0]!.title) || a[0]!.id.localeCompare(b[0]!.id));
}

const byNewest = (a: VaultEntry, b: VaultEntry): number => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id);

function sameUrl(a: string, b: string): boolean {
  const ha = parseHost(a);
  const hb = parseHost(b);
  if (!ha || !hb) return a.trim() === b.trim();
  if (stripWww(ha) !== stripWww(hb)) return false;
  // Same host: keep both only when they point at different paths
  const path = (u: string): string => {
    try {
      return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(u) ? u : `https://${u}`).pathname.replace(/\/+$/, '');
    } catch {
      return u;
    }
  };
  return path(a) === path(b);
}

function totpUri(t: NonNullable<VaultEntry['totp']>): string {
  const label = encodeURIComponent(t.label ?? t.issuer ?? 'account');
  const q = new URLSearchParams({ secret: t.secret, algorithm: t.algorithm, digits: String(t.digits), period: String(t.period) });
  if (t.issuer) q.set('issuer', t.issuer);
  return `otpauth://totp/${label}?${q.toString()}`;
}

/**
 * Merges `others` into `keep` and returns the merged entry (same id as `keep`).
 *  - Title, username, e-mail, TOTP and icon come from `keep`; empty ones are filled from the others.
 *  - `keep`'s password stays current; every other distinct password (and the others' password
 *    histories) goes into the password history, dated when that entry last changed.
 *  - A second, different TOTP secret is kept as a hidden custom field so it is never lost.
 *  - URLs, passkeys (by credential id), tags and custom fields are combined; notes are joined.
 *  - The merged entry keeps the earliest creation date.
 */
export function mergeEntries(keep: VaultEntry, others: readonly VaultEntry[], now: ISODateString): VaultEntry {
  const all = [keep, ...others];
  const pick = <K extends 'username' | 'email' | 'icon'>(key: K): VaultEntry[K] =>
    all.map((e) => e[key]).find((v) => typeof v === 'string' && v.trim() !== '') as VaultEntry[K];

  // Passwords: the kept one stays current; the rest become history
  const history: PasswordHistoryItem[] = [];
  const seen = new Set<string>([keep.password]);
  const pushHistory = (password: string, changedAt: ISODateString): void => {
    if (!password || seen.has(password)) return;
    seen.add(password);
    history.push({ password, changedAt });
  };
  let password = keep.password;
  if (!password) {
    const donor = others.find((o) => o.password);
    if (donor) {
      password = donor.password;
      seen.add(password);
    }
  }
  for (const o of others) pushHistory(o.password, o.updatedAt);
  for (const e of all) for (const h of e.passwordHistory ?? []) pushHistory(h.password, h.changedAt);
  history.sort((a, b) => b.changedAt.localeCompare(a.changedAt));

  // TOTP: keep the first; a different secret from another entry is kept as a hidden field
  const totps = all.map((e) => e.totp).filter((t): t is NonNullable<VaultEntry['totp']> => !!t);
  const totp = totps[0];
  const extraTotp: CustomField[] = [];
  for (const t of totps.slice(1)) {
    if (t.secret !== totp?.secret && !extraTotp.some((f) => f.value === totpUri(t))) {
      extraTotp.push({ name: 'TOTP', value: totpUri(t), hidden: true });
    }
  }

  const urls: string[] = [];
  for (const u of all.flatMap((e) => e.urls)) if (!urls.some((x) => sameUrl(x, u))) urls.push(u);

  const passkeys: PasskeyCredential[] = [];
  for (const p of all.flatMap((e) => e.passkeys ?? [])) if (!passkeys.some((x) => x.credentialId === p.credentialId)) passkeys.push(p);

  const customFields: CustomField[] = [];
  for (const f of [...all.flatMap((e) => e.customFields), ...extraTotp]) {
    if (!customFields.some((x) => x.name === f.name && x.value === f.value)) customFields.push(f);
  }

  const notes: string[] = [];
  for (const n of all.map((e) => e.notes.trim())) if (n && !notes.includes(n)) notes.push(n);

  const username = pick('username') ?? '';
  const email = pick('email');
  const icon = pick('icon');
  const createdAt = all.map((e) => e.createdAt).sort()[0] ?? keep.createdAt;
  const { deletedAt: _d, passwordHistory: _h, totp: _t, passkeys: _p, icon: _i, email: _e, ...base } = keep;

  return {
    ...base,
    title: keep.title.trim() || others.find((o) => o.title.trim())?.title || keep.title,
    username,
    ...(email ? { email } : {}),
    password,
    urls,
    notes: notes.join('\n\n---\n\n'),
    ...(totp ? { totp } : {}),
    ...(passkeys.length > 0 ? { passkeys } : {}),
    tags: [...new Set(all.flatMap((e) => e.tags))],
    customFields,
    favorite: all.some((e) => e.favorite),
    ...(icon ? { icon } : {}),
    ...(history.length > 0 ? { passwordHistory: history } : {}),
    createdAt,
    updatedAt: now,
  };
}
