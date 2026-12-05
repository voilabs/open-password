/**
 * chrome.storage tabanlı KeyValueStore uygulamaları.
 *  - ChromeLocalStore:   kalıcı; YALNIZCA şifreli veri ve gizli olmayan meta.
 *  - ChromeSessionStore: RAM'de, tarayıcı kapanınca silinir (oturum anahtarı).
 */

import type { KeyValueStore } from '@core/storage/adapter';

class ChromeAreaStore implements KeyValueStore {
  constructor(private readonly area: chrome.storage.StorageArea) {}

  async get<T>(key: string): Promise<T | undefined> {
    const r = await this.area.get(key);
    return r[key] as T | undefined;
  }

  async set<T>(key: string, value: T): Promise<void> {
    await this.area.set({ [key]: value });
  }

  async remove(key: string): Promise<void> {
    await this.area.remove(key);
  }

  async keys(prefix = ''): Promise<string[]> {
    const all = await this.area.get(null);
    return Object.keys(all).filter((k) => k.startsWith(prefix));
  }

  async clear(): Promise<void> {
    await this.area.clear();
  }
}

export class ChromeLocalStore extends ChromeAreaStore {
  constructor() {
    super(chrome.storage.local);
  }
}

export class ChromeSessionStore extends ChromeAreaStore {
  constructor() {
    super(chrome.storage.session);
  }
}
