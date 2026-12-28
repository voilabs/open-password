/**
 * CredentialMatcher: which entries belong to a page, in which order, and which of their values a
 * form asked for. Pure functions over decrypted entries; they never leave the background.
 */

import type { UUID, VaultEntry } from '@core/types';
import { parseHost, type UrlMatchMode } from '@core/url';
import type { MatchedEntry } from '@core/vault';
import type { FillPlan } from '../shared/messages';
import { lookalikeOf, originOf } from '../shared/security-policy';
import { normalize } from '../shared/text';

/** When each entry was last filled: entry id → epoch ms. */
export type LastUsed = Readonly<Record<string, number>>;
const MAX_REMEMBERED = 500;

/** How closely an entry's best URL fits the page: same address, same origin, same host, same domain. */
function closeness(entry: Pick<VaultEntry, 'urls'>, pageUrl: string): number {
  const origin = originOf(pageUrl);
  const host = parseHost(pageUrl);
  const path = new URL(pageUrl).pathname;
  let best = 0;
  for (const raw of entry.urls) {
    if (parseHost(raw) !== host) continue;
    const url = raw.includes('://') ? raw : `https://${raw}`;
    if (originOf(url) !== origin) best = Math.max(best, 1);
    else {
      const p = new URL(url).pathname;
      best = Math.max(best, p !== '/' && p === path ? 3 : 2);
    }
  }
  return best;
}

/** Closest first; accounts that fit equally well are ordered by when they were last used. */
export function rankMatches<T extends { readonly match: MatchedEntry }>(list: readonly T[], pageUrl: string, lastUsed: LastUsed): T[] {
  return list
    .map((item, i) => ({
      item, i,
      exact: item.match.quality === 'exact' ? 1 : 0,
      close: closeness(item.match.entry, pageUrl),
      used: lastUsed[item.match.entry.id] ?? 0,
    }))
    .sort((a, b) => b.exact - a.exact || b.close - a.close || b.used - a.used || a.i - b.i)
    .map((x) => x.item);
}

export function rememberUse(lastUsed: LastUsed, id: UUID, now: number): LastUsed {
  const list = Object.entries({ ...lastUsed, [id]: now }).sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(list.slice(0, MAX_REMEMBERED));
}

/** The saved domain this page imitates, when no entry belongs to the page itself. */
export function imitatedDomain(
  pageUrl: string,
  view: { matchForUrl(url: string, mode: UrlMatchMode): MatchedEntry[]; list(): VaultEntry[] },
  mode: UrlMatchMode,
): string | null {
  if (view.matchForUrl(pageUrl, mode).length) return null;
  return lookalikeOf(pageUrl, view.list().flatMap((e) => e.urls));
}

export interface FillValues {
  readonly username: string;
  readonly password: string;
  readonly custom: Array<{ index: number; value: string }>;
}

/** Only the values the page has a field for. */
export function valuesFor(entry: Pick<VaultEntry, 'username' | 'email' | 'password' | 'customFields'>, plan: FillPlan, passwordOnly = false): FillValues {
  const email = entry.email ?? '';
  const username = passwordOnly || !plan.username ? '' : plan.username === 'email' ? email || entry.username : entry.username || email;
  const custom: Array<{ index: number; value: string }> = [];
  if (!passwordOnly) {
    const byName = new Map<string, string>();
    for (const f of entry.customFields) {
      const name = normalize(f.name);
      if (name && f.value && !byName.has(name)) byName.set(name, f.value);
    }
    plan.custom.forEach((names, index) => {
      const hit = names.find((n) => byName.has(n));
      if (hit !== undefined) custom.push({ index, value: byName.get(hit)! });
    });
  }
  return { username, password: plan.password ? entry.password : '', custom };
}
