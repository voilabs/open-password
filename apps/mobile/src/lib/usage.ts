/**
 * When each entry was last used on this phone: password or 2FA code copied, or filled by the system
 * autofill (the native side keeps its own record). Ids and times only; never synced.
 */
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { UUID } from '@core/types';
import { moveUse, parseUse, rememberUse, type LastUsed } from '@core/usage';
import { OpAutofill } from '../../modules/op-autofill';

const KEY = 'op-last-used';
let writes: Promise<unknown> = Promise.resolve();

/** Changes the record one after another, so that two uses at once are both kept. */
function update(change: (now: LastUsed) => LastUsed): Promise<void> {
  const next = writes.then(async () => AsyncStorage.setItem(KEY, JSON.stringify(change(parseUse(await AsyncStorage.getItem(KEY))))));
  writes = next.catch(() => undefined);
  return next.catch(() => undefined);
}

export const markUsed = (id: UUID): Promise<void> => update((u) => rememberUse(u, id, Date.now()));

/** What was copied in the app together with what the system autofill filled: the later time counts. */
async function loadUsed(): Promise<LastUsed> {
  await writes;
  const [own, native] = await Promise.all([
    AsyncStorage.getItem(KEY),
    // An older native build does not have this function yet
    OpAutofill?.getUsage?.().catch(() => null) ?? null,
  ]);
  const all: Record<string, number> = { ...parseUse(own) };
  for (const [id, at] of Object.entries(parseUse(native))) all[id] = Math.max(all[id] ?? 0, at);
  return all;
}

export async function moveUsed(keepId: UUID, otherIds: readonly UUID[]): Promise<void> {
  const all = await loadUsed();
  await update(() => moveUse(all, keepId, otherIds));
}

export async function forgetUsed(): Promise<void> {
  await writes;
  await AsyncStorage.removeItem(KEY);
}

/** @param refresh loads again when this changes */
export function useLastUsed(refresh?: unknown): LastUsed {
  const [used, setUsed] = useState<LastUsed>({});
  useEffect(() => {
    let on = true;
    void loadUsed().then((u) => on && setUsed(u), () => undefined);
    return () => { on = false; };
  }, [refresh]);
  return used;
}
