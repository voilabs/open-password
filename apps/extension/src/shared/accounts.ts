/**
 * "Which account?" when saving: picking the existing entries a new password or passkey could
 * belong to, and attaching it to the one the user chose. Pure functions (no chrome.* calls) so the
 * background and the tests share them.
 */

import { entryIdentities } from '@core/duplicates';
import type { PasskeyCredential, VaultEntry, VaultEntryInput } from '@core/types';
import { hostInRpScope, parseHost, registrableDomain, type UrlMatchMode } from '@core/url';
import { entryMatch } from '@core/vault';
import type { SaveCandidate } from './messages';

export interface OwnedEntry {
  readonly entry: VaultEntry;
  readonly vaultId: string;
}

export interface CandidateList {
  readonly candidates: SaveCandidate[];
  readonly suggestedEntryId: string | null;
}

/** At most this many accounts are listed on a card. */
export const MAX_CANDIDATES = 8;

function toCandidate({ entry, vaultId }: OwnedEntry): SaveCandidate {
  return {
    id: entry.id,
    title: entry.title,
    username: entry.username,
    email: entry.email ?? '',
    vaultId,
    host: parseHost(entry.urls[0] ?? '') ?? '',
    passkeys: entry.passkeys?.length ?? 0,
    updatedAt: entry.updatedAt,
  };
}

/** Whether the entry signs in with one of `names` (case-insensitive username or e-mail). */
export function signsInAs(entry: Pick<VaultEntry, 'username' | 'email'>, names: readonly string[]): boolean {
  const ids = entryIdentities(entry);
  return names.some((n) => {
    const v = n.trim().toLowerCase();
    return v !== '' && ids.includes(v);
  });
}

/** What makes two entries the same account to the user: same sign-in, password, sites and passkeys. */
function sameness({ entry }: OwnedEntry): string {
  return JSON.stringify([
    entry.title.trim().toLowerCase(),
    entry.username.trim().toLowerCase(),
    (entry.email ?? '').trim().toLowerCase(),
    entry.password,
    [...entry.urls.map((u) => parseHost(u) ?? u)].sort(),
    (entry.passkeys ?? []).map((p) => p.credentialId).sort(),
  ]);
}

/**
 * One row per account: an entry listed twice (the same vault opened twice) or a copy that looks
 * exactly the same (an import done twice) would give rows the user cannot tell apart.
 */
function distinct(list: readonly OwnedEntry[]): OwnedEntry[] {
  const ids = new Set<string>();
  const seen = new Set<string>();
  const out: OwnedEntry[] = [];
  for (const o of [...list].sort((a, b) => b.entry.updatedAt.localeCompare(a.entry.updatedAt))) {
    const key = sameness(o);
    if (ids.has(o.entry.id) || seen.has(key)) continue;
    ids.add(o.entry.id);
    seen.add(key);
    out.push(o);
  }
  return out;
}

function rank(all: OwnedEntry[], names: readonly string[], pageUrl: string | null): CandidateList {
  const list = distinct(all);
  const scored = list.map((o) => ({
    o,
    who: signsInAs(o.entry, names) ? 0 : 1,
    where: pageUrl && entryMatch(o.entry, pageUrl, 'host') === 'exact' ? 0 : 1,
  }));
  scored.sort((a, b) => a.who - b.who || a.where - b.where || b.o.entry.updatedAt.localeCompare(a.o.entry.updatedAt));
  const top = scored.slice(0, MAX_CANDIDATES);
  const suggested = top.find((s) => s.who === 0);
  return { candidates: top.map((s) => toCandidate(s.o)), suggestedEntryId: suggested ? suggested.o.entry.id : null };
}

/**
 * Entries a password typed on `pageUrl` could be saved to: every login of the same registrable
 * domain (the user picks one explicitly, so sibling subdomains are offered too). The entry signing
 * in as `username` comes first and is suggested.
 */
export function passwordCandidates(entries: readonly OwnedEntry[], pageUrl: string, username: string): CandidateList {
  const host = parseHost(pageUrl);
  if (!host) return { candidates: [], suggestedEntryId: null };
  const site = registrableDomain(host);
  const list = entries.filter(({ entry }) => entry.urls.some((u) => {
    const h = parseHost(u);
    return !!h && registrableDomain(h) === site;
  }));
  return rank(list, [username], pageUrl);
}

/**
 * Entries a new passkey for `rpId` could be attached to: logins whose URL lies within the RP ID's
 * scope (the RP ID itself or one of its subdomains, where the passkey will work). The entry signing
 * in as the WebAuthn user name or display name is suggested.
 */
export function passkeyCandidates(entries: readonly OwnedEntry[], rpId: string, origin: string, names: readonly string[]): CandidateList {
  const list = entries.filter(({ entry }) => entry.urls.some((u) => {
    const h = parseHost(u);
    return !!h && hostInRpScope(h, rpId);
  }));
  return rank(list, names, origin);
}

/**
 * The entry with `pageUrl` added to its URLs when it would not match that page yet. An entry the
 * user limited to one path keeps that limit: its own origin is not added on top.
 */
function withUrl(entry: VaultEntry, pageUrl: string, mode: UrlMatchMode): string[] {
  if (entryMatch({ urls: entry.urls, matchMode: 'origin' }, pageUrl) !== 'none') return [...entry.urls];
  return entryMatch(entry, pageUrl, mode) === 'none' ? [...entry.urls, pageUrl] : [...entry.urls];
}

function inputOf(entry: VaultEntry): VaultEntryInput {
  const { id: _i, createdAt: _c, updatedAt: _u, passwordHistory: _h, deletedAt: _d, ...rest } = entry;
  return rest;
}

/**
 * The chosen entry with the new passkey attached. A passkey the site made earlier for the same
 * account (same RP ID and user handle) is replaced; the page's origin is added to the URLs so the
 * entry also fills there; an empty username takes the passkey's user name.
 */
export function attachPasskey(entry: VaultEntry, credential: PasskeyCredential, origin: string, mode: UrlMatchMode): VaultEntryInput {
  const kept = (entry.passkeys ?? []).filter((p) => !(p.rpId === credential.rpId && p.userHandle === credential.userHandle));
  return {
    ...inputOf(entry),
    username: entry.username || (entry.email ? '' : credential.userName),
    urls: withUrl(entry, origin, mode),
    passkeys: [...kept, credential],
  };
}

/**
 * The chosen entry with a new password (the old one moves to the password history when the vault
 * saves it). Empty username / e-mail are filled from what the user typed or edited.
 */
export function attachPassword(
  entry: VaultEntry,
  password: string,
  pageUrl: string,
  mode: UrlMatchMode,
  edits: { title?: string; username?: string; email?: string },
): VaultEntryInput {
  const typed = edits.username?.trim() ?? '';
  const email = edits.email?.trim() ?? '';
  return {
    ...inputOf(entry),
    ...(edits.title ? { title: edits.title } : {}),
    username: entry.username || (typed && !signsInAs(entry, [typed]) ? typed : entry.username),
    ...(!entry.email && email ? { email } : {}),
    password,
    urls: withUrl(entry, pageUrl, mode),
  };
}
