/** CLI için tek bir JSON dosyasına yazan anahtar-değer deposu (yalnızca şifreli veri ve meta). */
import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { KeyValueStore } from '../../../src/core/storage/adapter';
import { atomicPrivateWrite, readOptional } from './files';

export class JsonFileStore implements KeyValueStore {
  #data: Record<string, unknown> | null = null;
  constructor(private readonly path: string) {}

  async #load(): Promise<Record<string, unknown>> {
    if (this.#data) return this.#data;
    const text = await readOptional(this.path);
    this.#data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    return this.#data;
  }
  async #flush(): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    await atomicPrivateWrite(this.path, JSON.stringify(this.#data));
  }
  async get<T>(key: string): Promise<T | undefined> {
    const v = (await this.#load())[key];
    return v === undefined ? undefined : (structuredClone(v) as T);
  }
  async set<T>(key: string, value: T): Promise<void> {
    (await this.#load())[key] = structuredClone(value);
    await this.#flush();
  }
  async remove(key: string): Promise<void> {
    const d = await this.#load();
    if (!(key in d)) return;
    delete d[key];
    await this.#flush();
  }
  async keys(prefix = ''): Promise<string[]> {
    return Object.keys(await this.#load()).filter((k) => k.startsWith(prefix));
  }
}
