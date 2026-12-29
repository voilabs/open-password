/**
 * When each entry was last used on this device: filled, signed in with (passkey), or its password or
 * 2FA code copied. Entry ids and times only; it stays on the device and is never synced.
 */

import type { UUID } from './types';

/** Entry id → epoch ms. */
export type LastUsed = Readonly<Record<string, number>>;
const MAX_REMEMBERED = 500;

export function rememberUse(lastUsed: LastUsed, id: UUID, now: number): LastUsed {
  const list = Object.entries({ ...lastUsed, [id]: now }).sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(list.slice(0, MAX_REMEMBERED));
}

/** After a merge the kept entry counts as used when any of the merged ones last was. */
export function moveUse(lastUsed: LastUsed, keepId: UUID, otherIds: readonly UUID[]): LastUsed {
  const last = Math.max(0, ...[keepId, ...otherIds].map((id) => lastUsed[id] ?? 0));
  const rest = Object.fromEntries(Object.entries(lastUsed).filter(([id]) => !(otherIds as readonly string[]).includes(id)));
  return last > 0 ? { ...rest, [keepId]: last } : rest;
}

/** Reads stored use times; anything that is not an id with a time is dropped. */
export function parseUse(raw: string | null | undefined): LastUsed {
  try {
    const v: unknown = JSON.parse(raw ?? '{}');
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v).filter((x): x is [string, number] => typeof x[1] === 'number' && Number.isFinite(x[1]) && x[1] > 0));
  } catch {
    return {};
  }
}
