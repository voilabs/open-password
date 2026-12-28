/**
 * LoginFlowManager (background side): between "the user picked this account" and "the password
 * field appeared", possibly on another page of the same site.
 *
 * Held in chrome.storage.session (memory only, closed to content scripts, cleared on lock), bound
 * to the tab and the origin it started on, good for one use and two minutes. Only the entry's id
 * is kept: the password is read from the vault when it is due.
 */

import type { KeyValueStore } from '@core/storage/adapter';
import type { UUID } from '@core/types';
import { sameLoginSite } from '../shared/security-policy';

interface Step {
  readonly entryId: UUID;
  readonly origin: string;
  readonly at: number;
}

export const FLOW_TTL_MS = 2 * 60_000;
const PREFIX = 'followup:';

export class LoginFlowManager {
  constructor(private readonly store: KeyValueStore, private readonly now: () => number = Date.now) {}

  async begin(tabId: number, entryId: UUID, origin: string): Promise<void> {
    await this.store.set<Step>(PREFIX + tabId, { entryId, origin, at: this.now() });
  }

  /** The account chosen in the earlier step, once. Null on another site or when it is too old. */
  async take(tabId: number, pageUrl: string): Promise<UUID | null> {
    const step = await this.store.get<Step>(PREFIX + tabId);
    if (!step) return null;
    await this.store.remove(PREFIX + tabId);
    return sameLoginSite(step.origin, pageUrl) && this.now() - step.at <= FLOW_TTL_MS ? step.entryId : null;
  }

  async end(tabId: number): Promise<void> {
    await this.store.remove(PREFIX + tabId);
  }

  /** Drops what expired. @returns how many are left */
  async purge(): Promise<number> {
    let left = 0;
    for (const key of await this.store.keys(PREFIX)) {
      const step = await this.store.get<Step>(key);
      if (step && this.now() - step.at <= FLOW_TTL_MS) left++;
      else await this.store.remove(key);
    }
    return left;
  }
}
