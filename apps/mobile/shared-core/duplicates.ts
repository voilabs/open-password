/**
 * Duplicate logins: finding entries that hold the same account, and merging them into one.
 *
 * Two entries are the same login when they share a site (registrable domain of any of their URLs,
 * so "accounts.example.com" and "example.com" count as one site) and an identity (username or
 * e-mail, case-insensitive; an e-mail typed into the username field counts as that e-mail). An entry
 * without either goes by the account names in its passkeys. When those are missing too, only an exact
 * copy counts as the same login; anything else on that site is a possible match
 * (findPossibleDuplicates), and the user decides. Entries without any site are compared by title.
 * Nothing is merged here without the caller asking: the find functions only report.
 */

import type { CustomField, ISODateString, PasskeyCredential, PasswordHistoryItem, VaultEntry, UUID } from './types';
import { parseHost, registrableDomain, stripWww } from './url';
import type { LastUsed } from './usage';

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

/** Account names to compare entries by: the entry's own, else those its passkeys were made for. */
export function accountNames(entry: Pick<VaultEntry, 'username' | 'email' | 'passkeys'>): string[] {
  const own = entryIdentities(entry);
  if (own.length > 0) return own;
  return [...new Set((entry.passkeys ?? []).map((p) => p.userName.trim().toLowerCase()).filter(Boolean))];
}

/** Sites of an entry's URLs, else (a passkey saved without a URL) the sites of its passkeys. */
function accountSites(entry: Pick<VaultEntry, 'urls' | 'passkeys'>): string[] {
  const sites = entrySites(entry);
  return sites.length > 0 ? sites : entrySites({ urls: (entry.passkeys ?? []).map((p) => p.rpId) });
}

/** Where an entry belongs: its sites, or its title when it has none (a note, a licence, a Wi-Fi password). */
function places(entry: VaultEntry): string[] {
  const sites = accountSites(entry);
  const title = entry.title.trim().toLowerCase();
  return sites.length > 0 ? sites : title ? [`title:${title}`] : [];
}

/** What to recognise an entry by within one place: its account names, else its whole secret content. */
function marks(entry: VaultEntry): string[] {
  const names = accountNames(entry);
  if (names.length > 0) return names.map((n) => `name:${n}`);
  const content = [
    entry.password,
    entry.totp?.secret ?? '',
    entry.notes.trim(),
    ...(entry.passkeys ?? []).map((p) => p.credentialId).sort(),
    ...entry.customFields.map((f) => `${f.name}=${f.value}`),
  ];
  return content.some(Boolean) ? [`copy:${JSON.stringify(content)}`] : [];
}

/** The other live entries that share a site with `entry`, newest change first. */
export function sameSiteEntries(entry: VaultEntry, entries: readonly VaultEntry[]): VaultEntry[] {
  const sites = new Set(accountSites(entry));
  return entries.filter((e) => e.id !== entry.id && !e.deletedAt && accountSites(e).some((s) => sites.has(s))).sort(byNewest);
}

/**
 * Sites where at least one entry carries no account name at all, each with every live entry of that
 * site. These may or may not be one account, so they are for the user to choose from.
 */
export function findPossibleDuplicates(entries: readonly VaultEntry[]): VaultEntry[][] {
  const bySite = new Map<string, VaultEntry[]>();
  for (const e of entries) {
    if (e.deletedAt) continue;
    for (const site of accountSites(e)) bySite.set(site, [...(bySite.get(site) ?? []), e]);
  }
  // Sites whose entries are all one login already are left to findDuplicateGroups
  const known = findDuplicateGroups(entries).map((g) => new Set(g.map((e) => e.id)));
  const seen = new Set<string>();
  return [...bySite.values()]
    .filter((g) => g.length > 1 && g.some((e) => accountNames(e).length === 0) && !known.some((k) => g.every((e) => k.has(e.id))))
    .map((g) => [...g].sort(byNewest))
    .filter((g) => {
      const key = g.map((e) => e.id).join();
      return !seen.has(key) && !!seen.add(key);
    })
    .sort((a, b) => a[0]!.title.localeCompare(b[0]!.title) || a[0]!.id.localeCompare(b[0]!.id));
}

/** The site itself tells these apart: they hold passkeys for one site with different user ids. */
export function haveDifferentPasskeyUsers(entries: readonly Pick<VaultEntry, 'passkeys'>[]): boolean {
  const user = new Map<string, string>();
  for (const p of entries.flatMap((e) => e.passkeys ?? [])) {
    if ((user.get(p.rpId) ?? p.userHandle) !== p.userHandle) return true;
    user.set(p.rpId, p.userHandle);
  }
  return false;
}

/** The account an entry shows to the user, '' when nothing in it names one. */
export function accountLabel(entry: Pick<VaultEntry, 'username' | 'email' | 'passkeys'>): string {
  return entry.username || entry.email || entry.passkeys?.find((p) => p.userName)?.userName || '';
}

/**
 * What to tick beforehand in a group from findPossibleDuplicates: the unnamed entries and the site's
 * only named one, unless the site tells them apart.
 */
export function likelySame(group: readonly VaultEntry[]): VaultEntry[] {
  const named = group.filter((e) => accountNames(e).length > 0);
  const pick = named.length === 1 ? [...group] : group.filter((e) => !named.includes(e));
  return pick.length > 1 && !haveDifferentPasskeyUsers(pick) ? pick : [];
}

/** Runs a find function on each vault by itself: entries of different vaults are never merged. */
export function findInEachVault(
  find: (entries: readonly VaultEntry[]) => VaultEntry[][],
  entries: readonly VaultEntry[],
  vaultOf: (id: UUID) => string | undefined,
): VaultEntry[][] {
  const byVault = new Map<string, VaultEntry[]>();
  for (const e of entries) byVault.set(vaultOf(e.id) ?? '', [...(byVault.get(vaultOf(e.id) ?? '') ?? []), e]);
  return [...byVault.values()].flatMap((list) => find(list));
}

/** What decides which entry of a group stays: the one used last, or the one changed last. */
export type KeepBy = 'used' | 'changed';

/** Entries in the order they are suggested to stay. Without any known use, one with an account name, then a password, then the newest. */
function keepOrder(entries: readonly VaultEntry[], by: KeepBy, lastUsed: LastUsed): VaultEntry[] {
  const rank = (e: VaultEntry): number => (accountNames(e).length > 0 ? 2 : 0) + (e.password ? 1 : 0);
  const used = (e: VaultEntry): number => lastUsed[e.id] ?? 0;
  return [...entries].sort((a, b) => (by === 'changed' ? byNewest(a, b) : used(b) - used(a) || rank(b) - rank(a) || byNewest(a, b)));
}

/** Which entry to keep unless the user says otherwise. */
export function suggestedKeep(entries: readonly VaultEntry[], by: KeepBy = 'used', lastUsed: LastUsed = {}): VaultEntry | undefined {
  return keepOrder(entries, by, lastUsed)[0];
}

/** What the user picked in a group: the entries to merge and, if they chose one, the entry to keep. */
export interface MergeChoice {
  readonly ids: readonly UUID[];
  readonly keep?: UUID | undefined;
}

/** The merge a choice stands for, or undefined while fewer than two entries are picked. */
export function mergePlan(
  group: readonly VaultEntry[],
  choice: MergeChoice,
  by: KeepBy = 'used',
  lastUsed: LastUsed = {},
): { keep: VaultEntry; others: VaultEntry[] } | undefined {
  const order = keepOrder(group.filter((e) => choice.ids.includes(e.id)), by, lastUsed);
  const keep = order.find((e) => e.id === choice.keep) ?? order[0];
  return keep && order.length > 1 ? { keep, others: order.filter((e) => e !== keep) } : undefined;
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
    for (const place of places(e)) {
      for (const mark of marks(e)) {
        const key = `${place}\u0000${mark}`;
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
