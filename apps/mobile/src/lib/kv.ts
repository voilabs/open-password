import AsyncStorage from '@react-native-async-storage/async-storage';
import type { KeyValueStore } from '@core/storage/adapter';

const ROOT = 'op:';

/** Varsayılan kasa öneksiz, diğerleri `v:<id>:` (eklentiyle aynı düzen). */
export const vaultPrefix = (id: string): string => (id === 'default' ? '' : `v:${id}:`);

/** AsyncStorage tabanlı KeyValueStore — yalnızca şifreli dosyalar ve meta saklanır. */
export class AsyncKvStore implements KeyValueStore {
  private readonly ns: string;
  constructor(prefix = '') {
    this.ns = ROOT + prefix;
  }
  async get<T>(key: string): Promise<T | undefined> {
    const raw = await AsyncStorage.getItem(this.ns + key);
    return raw == null ? undefined : (JSON.parse(raw) as T);
  }
  async set<T>(key: string, value: T): Promise<void> {
    await AsyncStorage.setItem(this.ns + key, JSON.stringify(value));
  }
  async remove(key: string): Promise<void> {
    await AsyncStorage.removeItem(this.ns + key);
  }
  async keys(prefix = ''): Promise<string[]> {
    const all = await AsyncStorage.getAllKeys();
    return all.filter((k) => k.startsWith(this.ns + prefix)).map((k) => k.slice(this.ns.length));
  }
  async clear(): Promise<void> {
    await AsyncStorage.multiRemove(await this.keys().then((ks) => ks.map((k) => this.ns + k)));
  }
}
