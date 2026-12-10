/**
 * Toolbar badge: how many vault entries match the tab, the same list the popup shows under
 * "For this site". Pure helpers so the background and the tests agree.
 */

import type { UrlMatchMode } from '@core/url';
import type { MatchedEntry } from '@core/vault';

/** Brand accent (theme.css --accent) and its ink, for a readable badge. */
export const BADGE_COLOR = '#5000D1';
export const BADGE_TEXT_COLOR = '#FCFBFF';

/** Anything that can list the entries for a page (one vault or all open vaults). */
export interface MatchSource {
  matchForUrl(pageUrl: string, defaultMode?: UrlMatchMode): MatchedEntry[];
}

/**
 * Number of entries matching `url`, or null when no badge may be shown: every vault locked
 * (the icon must not reveal that entries exist) or a page that is not http(s).
 */
export function badgeCount(url: string | undefined, source: MatchSource | null, mode: UrlMatchMode): number | null {
  if (!source || !url || !/^https?:\/\//i.test(url)) return null;
  return source.matchForUrl(url, mode).length;
}

/** Badge text: empty for no badge or zero matches, "99+" past two digits. */
export function badgeText(count: number | null): string {
  if (!count || count < 1) return '';
  return count > 99 ? '99+' : String(count);
}
