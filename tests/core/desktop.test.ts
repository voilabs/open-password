import { EventEmitter } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { afterEach, describe, expect, it } from 'vitest';
import { createDesktopServer } from '../../apps/desktop/src/server';
import { EncryptedCache, MemoryStore } from '../../src/core/storage/adapter';
import { StorageError, type FetchLike } from '../../src/core/storage/backend';
import { DesktopBackend } from '../../src/core/storage/desktop';
import { Vault, emptyEntryInput } from '../../src/core/vault';

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop()!;
    await fn();
  }
});

/** TCP soketi açmadan `createDesktopServer`'ı doğrudan `FetchLike` ile bağlar. */
function serverFetch(server: Server, state: { online: boolean }): FetchLike {
  return async (input, init) => {
    if (!state.online) throw new Error('ECONNREFUSED');
    const parsed = new URL(input);
    const bodyText = typeof init?.body === 'string' ? init.body : '';
    const req = Readable.from(bodyText ? [Buffer.from(bodyText, 'utf8')] : []) as unknown as IncomingMessage;
    req.method = init?.method ?? 'GET';
    req.url = `${parsed.pathname}${parsed.search}`;
    const rawHeaders: Record<string, string> = { host: parsed.host };
    if (init?.headers) {
      for (const [k, v] of Object.entries(init.headers as Record<string, string>)) {
        rawHeaders[k.toLowerCase()] = v;
      }
    }
    req.headers = rawHeaders;

    return await new Promise<Response>((resolve) => {
      const chunks: Buffer[] = [];
      const resHeaders = new Map<string, string>();
      let statusCode = 200;

      const res = new EventEmitter() as unknown as ServerResponse;
      res.setHeader = (name: string, value: string | number | readonly string[]) => {
        resHeaders.set(name.toLowerCase(), Array.isArray(value) ? value.join(', ') : String(value));
        return res;
      };
      res.writeHead = ((code: number, headers?: Record<string, string>) => {
        statusCode = code;
        if (headers) {
          for (const [k, v] of Object.entries(headers)) resHeaders.set(k.toLowerCase(), v);
        }
        return res;
      }) as unknown as ServerResponse['writeHead'];
      res.end = (chunk?: unknown) => {
        if (chunk !== undefined) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
        }
        const body = statusCode === 204 ? null : Buffer.concat(chunks).toString('utf8');
        resolve(new Response(body, { status: statusCode, headers: Object.fromEntries(resHeaders) }));
        return res;
      };

      server.emit('request', req, res);
    });
  };
}

describe('Desktop yerel senkronizasyon sunucusu & DesktopBackend', () => {
  it('kasa oluşturur, kayıtları eşitler, ikinci istemciye çeker ve çevrimdışı hatayı NETWORK olarak döner', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'openpw-desktop-'));
    const server = createDesktopServer({ dataDir: dir, token: 'gizli-anahtar' });
    cleanups.push(async () => {
      await rm(dir, { recursive: true, force: true });
    });

    const net = { online: true };
    const fetchImpl = serverFetch(server, net);
    const url = 'http://127.0.0.1:43110';

    const backend1 = new DesktopBackend({ url, token: 'gizli-anahtar' }, fetchImpl);
    expect((await backend1.checkAccess()).canWrite).toBe(true);

    // Yanlış token → UNAUTHORIZED
    const badBackend = new DesktopBackend({ url, token: 'yanlis' }, fetchImpl);
    await expect(badBackend.checkAccess()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });

    // Birinci cihazda kasa oluştur ve kayıt ekle
    const cache1 = new EncryptedCache(new MemoryStore());
    const v1 = await Vault.create('cok-guclu-master-parola', backend1, cache1);
    const created = await v1.add({ ...emptyEntryInput(), title: 'GitHub', username: 'ali', password: 'pw1' });
    await v1.sync();

    // İkinci cihazdan aynı masaüstü sunucusuna bağlanıp kasayı aç
    const cache2 = new EncryptedCache(new MemoryStore());
    const backend2 = new DesktopBackend({ url, token: 'gizli-anahtar' }, fetchImpl);
    const meta2 = await Vault.loadMeta(backend2, cache2);
    expect(meta2).not.toBeNull();
    const v2 = await Vault.unlock('cok-guclu-master-parola', meta2!, backend2, cache2);
    await v2.sync();
    expect(v2.list().map((e) => e.title)).toEqual(['GitHub']);

    // Güncelleme + eşitleme
    await v2.update(created.id, { ...emptyEntryInput(), title: 'GitHub Pro', username: 'ali', password: 'pw2' });
    await v2.sync();
    await v1.sync();
    expect(v1.get(created.id)?.title).toBe('GitHub Pro');

    // Sunucu kapatıldığında NETWORK hatası dönmeli (çevrimdışı önbellek modu)
    net.online = false;
    await expect(backend1.checkAccess()).rejects.toBeInstanceOf(StorageError);
    await expect(backend1.checkAccess()).rejects.toMatchObject({ code: 'NETWORK' });
  });

  it('token olmadan, yabancı kökenden veya yanlış Host ile gelen istekleri reddeder', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'openpw-desktop-'));
    cleanups.push(async () => {
      await rm(dir, { recursive: true, force: true });
    });
    const net = { online: true };
    const call = (server: Server, url: string, headers: Record<string, string>) => serverFetch(server, net)(url, { headers });
    const server = createDesktopServer({ dataDir: dir, token: 'gizli-anahtar' });
    const ok = { Authorization: 'Bearer gizli-anahtar' };

    expect((await call(server, 'http://127.0.0.1:43110/vault/entries', {})).status).toBe(401);
    expect((await call(server, 'http://127.0.0.1:43110/vault/entries', ok)).status).toBe(200);

    const page = await call(server, 'http://127.0.0.1:43110/vault/entries', { ...ok, Origin: 'https://evil.example' });
    expect(page.status).toBe(403);
    expect(page.headers.get('access-control-allow-origin')).toBeNull();

    const ext = await call(server, 'http://127.0.0.1:43110/vault/entries', { ...ok, Origin: 'chrome-extension://abcdef' });
    expect(ext.status).toBe(200);
    expect(ext.headers.get('access-control-allow-origin')).toBe('chrome-extension://abcdef');

    expect((await call(server, 'http://evil.example:43110/vault/entries', ok)).status).toBe(421);

    const health = await call(server, 'http://127.0.0.1:43110/health', {});
    expect(await health.json()).toMatchObject({ ok: true, authRequired: true });

    const open = createDesktopServer({ dataDir: dir, token: '' });
    expect((await call(open, 'http://127.0.0.1:43110/vault/entries', {})).status).toBe(401);
    expect((await call(open, 'http://127.0.0.1:43110/vault/entries', { Authorization: 'Bearer ' })).status).toBe(401);
  });
});
