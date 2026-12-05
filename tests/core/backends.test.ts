/**
 * GitLab ve WebDAV arka uçları — sahte sunucularla uçtan uca senkron:
 * yükleme, ikinci cihazdan çekme, çakışma (yerel kazanır), silme. Ayrıca yalnızca-yerel kasa.
 */
import { describe, expect, it } from 'vitest';
import { EncryptedCache, MemoryStore } from '../../src/core/storage/adapter';
import type { FetchLike, RemoteBackend } from '../../src/core/storage/backend';
import { GitLabBackend } from '../../src/core/storage/gitlab';
import { SyncEngine } from '../../src/core/storage/sync';
import { WebDavBackend, parseMultistatus } from '../../src/core/storage/webdav';
import type { EncryptedFile, UUID } from '../../src/core/types';
import { Vault, emptyEntryInput } from '../../src/core/vault';

const ID = '22222222-2222-4222-8222-222222222222' as UUID;
const file = (d: string): EncryptedFile => ({ v: 1, salt: 'AAAA', iv: 'BBBB', data: d }) as EncryptedFile;
const res = (status: number, body?: string, headers: Record<string, string> = {}): Response =>
  new Response(status === 204 || body === undefined ? null : body, { status, headers });

// ---------------------------------------------------------------------------
// Sahte WebDAV sunucusu
// ---------------------------------------------------------------------------
function fakeWebDav(): { fetch: FetchLike; files: Map<string, { text: string; etag: string }> } {
  const files = new Map<string, { text: string; etag: string }>();
  const dirs = new Set<string>();
  let n = 0;
  const base = '/dav/op/';
  const fetch: FetchLike = async (url, init) => {
    const path = decodeURIComponent(new URL(url).pathname).replace(base, '');
    const h = new Headers(init?.headers);
    if (h.get('authorization') !== `Basic ${btoa('ali:s3cret')}`) return res(401);
    const m = init?.method ?? 'GET';
    if (m === 'MKCOL') {
      if (dirs.has(path)) return res(405);
      dirs.add(path);
      return res(201);
    }
    if (m === 'PROPFIND') {
      if (path !== '' && !dirs.has(path) && !files.has(path)) return res(404);
      const items = h.get('depth') === '1' ? [...files].filter(([p]) => p.startsWith(path) && p !== path) : [];
      const xml =
        `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:"><d:response><d:href>${base}${path}</d:href></d:response>` +
        items.map(([p, f]) => `<d:response><d:href>${base}${p}</d:href><d:propstat><d:prop><d:getetag>${f.etag}</d:getetag></d:prop></d:propstat></d:response>`).join('') +
        '</d:multistatus>';
      return res(207, xml);
    }
    const cur = files.get(path);
    if (m === 'GET') return cur ? res(200, cur.text, { ETag: cur.etag }) : res(404);
    if (m === 'PUT') {
      if (!dirs.has(path.slice(0, path.lastIndexOf('/') + 1))) return res(409);
      if (h.get('if-none-match') === '*' && cur) return res(412);
      if (h.has('if-match') && cur?.etag !== h.get('if-match')) return res(412);
      const etag = `"e${++n}"`;
      files.set(path, { text: String(init?.body), etag });
      return res(cur ? 204 : 201, undefined, { ETag: etag });
    }
    if (m === 'DELETE') {
      if (!cur) return res(404);
      if (h.has('if-match') && cur.etag !== h.get('if-match')) return res(412);
      files.delete(path);
      return res(204);
    }
    return res(405);
  };
  return { fetch, files };
}

// ---------------------------------------------------------------------------
// Sahte GitLab sunucusu
// ---------------------------------------------------------------------------
function fakeGitLab(): { fetch: FetchLike; files: Map<string, { text: string; blob: string; commit: string }> } {
  const files = new Map<string, { text: string; blob: string; commit: string }>();
  let n = 0;
  const prefix = `/api/v4/projects/${encodeURIComponent('ali/kasa')}`;
  const fetch: FetchLike = async (url, init) => {
    const u = new URL(url);
    if (new Headers(init?.headers).get('private-token') !== 'glpat-xxxxxxxxxxxxxxxxxxxx') return res(401);
    const p = u.pathname.slice(prefix.length);
    const m = init?.method ?? 'GET';
    if (p === '') return res(200, JSON.stringify({ visibility: 'private', permissions: { project_access: { access_level: 40 } } }));
    if (p === '/repository/tree') {
      const items = [...files].filter(([path]) => path.startsWith('vault/')).map(([path, f]) => ({ id: f.blob, name: path.split('/').pop(), type: 'blob' }));
      return items.length ? res(200, JSON.stringify(items)) : res(404);
    }
    const path = decodeURIComponent(p.replace('/repository/files/', ''));
    const cur = files.get(path);
    const body = init?.body ? (JSON.parse(String(init.body)) as { content?: string; last_commit_id?: string }) : {};
    if (m === 'HEAD') return cur ? res(200, undefined, { 'X-Gitlab-Blob-Id': cur.blob, 'X-Gitlab-Last-Commit-Id': cur.commit }) : res(404);
    if (m === 'GET') {
      return cur ? res(200, JSON.stringify({ encoding: 'base64', content: btoa(cur.text), blob_id: cur.blob })) : res(404);
    }
    const next = (): { blob: string; commit: string } => ({ blob: `b${++n}`, commit: `c${n}` });
    if (m === 'POST') {
      if (cur) return res(400, '{"message":"already exists"}');
      files.set(path, { text: body.content!, ...next() });
      return res(201, '{}');
    }
    if (m === 'PUT') {
      if (!cur || cur.commit !== body.last_commit_id) return res(400, '{"message":"changed"}');
      files.set(path, { text: body.content!, ...next() });
      return res(200, '{}');
    }
    if (m === 'DELETE') {
      if (!cur || cur.commit !== body.last_commit_id) return res(400);
      files.delete(path);
      return res(204);
    }
    return res(405);
  };
  return { fetch, files };
}

// ---------------------------------------------------------------------------
// Ortak senaryo
// ---------------------------------------------------------------------------
async function scenario(make: () => RemoteBackend): Promise<void> {
  const a = new SyncEngine(make(), new EncryptedCache(new MemoryStore()));
  const b = new SyncEngine(make(), new EncryptedCache(new MemoryStore()));

  await a.saveLocal(ID, file('one'));
  expect((await a.sync()).pushed).toEqual([ID]);
  expect((await b.sync()).pulled).toEqual([ID]);
  expect((await b.listLocal())[0]?.file.data).toBe('one');

  // İki cihaz aynı kaydı değiştirir → b önce gönderir, a çakışır (varsayılan: yerel kazanır)
  await b.saveLocal(ID, file('from-b'));
  await a.saveLocal(ID, file('from-a'));
  await b.sync();
  const ra = await a.sync();
  expect(ra.conflicts).toEqual([ID]);
  expect(ra.pushed).toEqual([ID]);
  await b.sync();
  expect((await b.listLocal())[0]?.file.data).toBe('from-a');

  await a.deleteLocal(ID);
  expect((await a.sync()).deletedRemote).toEqual([ID]);
  expect((await b.sync()).deletedLocal).toEqual([ID]);
}

describe('WebDAV', () => {
  it('PROPFIND ayrıştırma (farklı ad alanı önekleri)', () => {
    const xml = `<D:multistatus xmlns:D="DAV:"><D:response><D:href>/a/vault/x.enc</D:href><D:propstat><D:prop><D:getetag>&quot;abc&quot;</D:getetag></D:prop></D:propstat></D:response></D:multistatus>`;
    expect(parseMultistatus(xml)).toEqual([{ href: '/a/vault/x.enc', etag: '"abc"' }]);
  });

  it('erişim kontrolü + senkron senaryosu', async () => {
    const srv = fakeWebDav();
    const make = (): RemoteBackend => new WebDavBackend({ url: 'https://dav.example.com/dav/op/', username: 'ali', password: 's3cret' }, srv.fetch);
    expect((await make().checkAccess()).canWrite).toBe(true);
    await scenario(make);
  });

  it('düz http adresi reddedilir', () => {
    expect(() => new WebDavBackend({ url: 'http://dav.example.com/', username: 'a', password: 'b' })).toThrow(/https/);
  });
});

describe('GitLab', () => {
  it('erişim kontrolü + senkron senaryosu', async () => {
    const srv = fakeGitLab();
    const make = (): RemoteBackend =>
      new GitLabBackend({ baseUrl: 'https://gitlab.example.com', project: 'ali/kasa', token: 'glpat-xxxxxxxxxxxxxxxxxxxx', branch: 'main' }, srv.fetch);
    expect((await make().checkAccess()).canWrite).toBe(true);
    await scenario(make);
  });
});

describe('Yalnızca bu cihaz', () => {
  it('uzak depolama olmadan kasa oluşturulur, kilit açılır, senkron boş döner', async () => {
    const cache = new EncryptedCache(new MemoryStore());
    const v = await Vault.create('correct horse battery', null, cache);
    const e = await v.add({ ...emptyEntryInput(), title: 'Yerel', username: 'u', password: 'p' });
    const r = await v.sync();
    expect(r.pushed).toEqual([]);
    const meta = await Vault.loadMeta(null, cache);
    const v2 = await Vault.unlock('correct horse battery', meta!, null, cache);
    expect(v2.get(e.id)?.title).toBe('Yerel');
  }, 30_000);
});
