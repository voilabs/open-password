/**
 * SavePromptManager: credentials a page submitted, from the moment they were sent until the user
 * decides about them.
 *
 *   captured ──(several signals say it worked)──▶ confirmed ──▶ card ──▶ saved / dismissed
 *       └────(error, form came back)──▶ forgotten
 *
 * Everything lives in chrome.storage.session: memory only, closed to content scripts, cleared when
 * the vault locks, and dropped after a few minutes. Nothing is written to the vault from here.
 */

import type { KeyValueStore } from '@core/storage/adapter';
import { evaluateOutcome, type Verdict } from '../shared/login-outcome';
import type { FormKind, MessageMap } from '../shared/messages';
import { sameLoginSite } from '../shared/security-policy';

export interface Pending {
  readonly host: string;
  /** Origin the credentials were typed on. */
  readonly url: string;
  readonly username: string;
  /** Empty while only the account name of a multi-step sign-in is known. */
  readonly password: string;
  /** Change forms: the old password, to find the entry it belongs to. */
  readonly currentPassword: string;
  readonly kind: FormKind;
  readonly confirmed: boolean;
  readonly frameId: number;
  readonly documentId: string;
  readonly at: number;
}

export interface Sender {
  readonly tabId: number;
  readonly tabUrl: string;
  readonly frameId: number;
  readonly documentId: string;
}

/** An account name waits this long for its password step, a submission for its result. */
const CARRY_MS = 5 * 60_000;
/** The card can be shown this long after the sign-in. */
export const PENDING_TTL_MS = 3 * 60_000;
const PREFIX = 'pending:';
const DISMISSED = 'dismissed';
const MAX_DISMISSED = 100;

export class SavePromptManager {
  constructor(private readonly store: KeyValueStore, private readonly now: () => number = Date.now) {}

  async get(tabId: number, tabUrl: string): Promise<Pending | null> {
    const p = await this.store.get<Pending>(PREFIX + tabId);
    if (!p) return null;
    if (!sameLoginSite(p.url, tabUrl) || this.now() - p.at > CARRY_MS) {
      await this.forget(tabId);
      return null;
    }
    return p;
  }

  /** The submission a card may be shown for now. */
  async ready(tabId: number, tabUrl: string): Promise<Pending | null> {
    const p = await this.get(tabId, tabUrl);
    return p?.password && p.confirmed && this.now() - p.at < PENDING_TTL_MS ? p : null;
  }

  /** What was just submitted, completed with the account name of an earlier step. Not stored yet. */
  async merge(from: Sender, req: MessageMap['content:capture']['req']): Promise<Pending> {
    const prev = await this.get(from.tabId, from.tabUrl);
    const url = new URL(from.tabUrl);
    return {
      host: url.hostname,
      url: url.origin,
      username: req.username.trim() || (prev && !prev.password ? prev.username : ''),
      password: req.password,
      currentPassword: req.currentPassword ?? '',
      kind: req.kind,
      confirmed: false,
      frameId: from.frameId,
      documentId: from.documentId,
      at: this.now(),
    };
  }

  async hold(tabId: number, p: Pending): Promise<void> {
    await this.store.set(PREFIX + tabId, p);
  }

  async forget(tabId: number): Promise<void> {
    await this.store.remove(PREFIX + tabId);
  }

  /** @returns true when the card should be shown now */
  async settle(tabId: number, tabUrl: string, verdict: Verdict): Promise<boolean> {
    const p = await this.get(tabId, tabUrl);
    if (!p?.password || p.confirmed || verdict === 'pending') return false;
    if (verdict === 'failure') {
      await this.forget(tabId);
      return false;
    }
    await this.hold(tabId, { ...p, confirmed: true, at: this.now() });
    return true;
  }

  /**
   * A document finished loading after a submission.
   * @param alive whether a document of the tab still exists
   */
  async arrive(
    from: Sender,
    page: MessageMap['content:arrived']['req'],
    alive: (documentId: string) => Promise<boolean>,
  ): Promise<{ verdict: Verdict; kind: FormKind } | null> {
    const p = await this.get(from.tabId, from.tabUrl);
    if (!p?.password || p.confirmed || p.documentId === from.documentId) return null;
    // Only the frame that submitted, or the page around it, can tell. Another iframe that happens to load says nothing.
    if (from.frameId !== p.frameId && (from.frameId !== 0 || (await alive(p.documentId)))) return null;
    const verdict = evaluateOutcome({
      kind: p.kind,
      formGone: page.form !== p.kind,
      movedOn: true,
      navigated: true,
      error: page.error,
      success: false,
      challenge: page.challenge,
      cleared: false,
      settled: true,
    });
    return { verdict, kind: p.kind };
  }

  // --- "Not now" is remembered for the session -----------------------------------------

  async dismiss(p: Pending): Promise<void> {
    const list = (await this.store.get<string[]>(DISMISSED)) ?? [];
    await this.store.set(DISMISSED, [...list, await digest(p)].slice(-MAX_DISMISSED));
  }

  async wasDismissed(p: Pending): Promise<boolean> {
    const list = await this.store.get<string[]>(DISMISSED);
    return !!list?.length && list.includes(await digest(p));
  }

  /** Drops what expired. @returns how many are left */
  async purge(): Promise<number> {
    let left = 0;
    for (const key of await this.store.keys(PREFIX)) {
      const p = await this.store.get<Pending>(key);
      if (p && this.now() - p.at <= CARRY_MS) left++;
      else await this.store.remove(key);
    }
    return left;
  }
}

/** One-way, and kept only in session memory next to the submission itself. */
async function digest(p: Pending): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify([p.url, p.username.toLowerCase(), p.password]));
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
}
