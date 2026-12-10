/**
 * Open Password — Masaüstü Yerel Senkronizasyon Sunucusu.
 *
 * Yalnızca `127.0.0.1` üzerinde dinler ve diskte şifreli `meta.json` ile
 * `{uuid}.enc` dosyalarını tutar. Master password veya açık metin veri
 * sunucuya asla gelmez.
 */

import { createHash, timingSafeEqual } from 'node:crypto';
import { mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { join } from 'node:path';

export interface DesktopServerOptions {
  /** Şifreli kasa dosyalarının saklanacağı klasör. */
  readonly dataDir: string;
  /** Zorunlu Bearer token. Boş ise sunucu her isteği 401 ile reddeder. */
  readonly token: string;
  readonly host?: string;
  readonly port?: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MiB

function sha256Hex(buf: Buffer | string): string {
  return createHash('sha256').update(buf).digest('hex');
}

function safeEqualStr(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

function sendJson(res: ServerResponse, status: number, body: unknown, extraHeaders?: Record<string, string>): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(payload);
}

/** Yalnızca tarayıcı eklentileri ve masaüstü uygulamasının kendi webview'i; web sayfaları reddedilir. */
export function originAllowed(origin: string): boolean {
  const o = origin.toLowerCase();
  if (/^(chrome-extension|moz-extension|safari-web-extension):\/\/[^/]+$/.test(o)) return true;
  return o === 'tauri://localhost' || o === 'http://tauri.localhost' || o === 'https://tauri.localhost';
}

/** DNS rebinding'e karşı: Host başlığı dinlenen loopback adresi olmalı. */
export function hostAllowed(host: string | undefined, port: number): boolean {
  if (!host) return false;
  const h = host.toLowerCase();
  return h === `127.0.0.1:${port}` || h === `localhost:${port}` || h === `[::1]:${port}`;
}

function setCors(req: IncomingMessage, res: ServerResponse): void {
  const origin = req.headers.origin;
  if (origin && originAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, If-Match, If-None-Match');
  res.setHeader('Access-Control-Expose-Headers', 'ETag');
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) throw new Error('PAYLOAD_TOO_LARGE');
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readFileIfExists(path: string): Promise<{ text: string; sha: string } | null> {
  try {
    const buf = await readFile(path);
    return { text: buf.toString('utf8'), sha: sha256Hex(buf) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

async function atomicWrite(path: string, content: string): Promise<string> {
  const tmp = `${path}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, content, 'utf8');
  await rename(tmp, path);
  return sha256Hex(content);
}

export function createDesktopServer(opts: DesktopServerOptions): Server {
  const token = (opts.token ?? '').trim();
  const port = opts.port ?? 43110;
  const vaultDir = join(opts.dataDir, 'vault');

  const checkAuth = (req: IncomingMessage): boolean => {
    if (!token) return false;
    const auth = req.headers.authorization ?? '';
    if (!auth.startsWith('Bearer ')) return false;
    return safeEqualStr(auth.slice(7).trim(), token);
  };

  const handlePut = async (req: IncomingMessage, res: ServerResponse, filePath: string): Promise<void> => {
    const body = await readBody(req);
    try {
      JSON.parse(body);
    } catch {
      sendJson(res, 400, { error: 'Geçersiz JSON' });
      return;
    }

    const existing = await readFileIfExists(filePath);
    const ifNoneMatch = req.headers['if-none-match'];
    const ifMatch = req.headers['if-match']?.toString().replace(/^"|"$/g, '');

    if (ifNoneMatch === '*' && existing !== null) {
      sendJson(res, 409, { error: 'Dosya zaten var' });
      return;
    }
    if (ifMatch !== undefined) {
      if (!existing || existing.sha !== ifMatch) {
        sendJson(res, 409, { error: 'Sürüm çakışması' });
        return;
      }
    }

    await mkdir(vaultDir, { recursive: true });
    const newSha = await atomicWrite(filePath, body);
    sendJson(res, 200, { sha: newSha }, { ETag: `"${newSha}"` });
  };

  return createServer((req, res) => {
    void (async () => {
      setCors(req, res);
      if (!hostAllowed(req.headers.host, req.socket?.localPort ?? port)) {
        sendJson(res, 421, { error: 'Yanlış Host' });
        return;
      }
      if (req.headers.origin !== undefined && !originAllowed(req.headers.origin)) {
        sendJson(res, 403, { error: 'Bu kaynağa izin verilmiyor' });
        return;
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const path = url.pathname;

      if (req.method === 'GET' && path === '/health') {
        sendJson(res, 200, { ok: true, service: 'open-password-desktop', version: '0.3.2', authRequired: true });
        return;
      }

      if (!checkAuth(req)) {
        sendJson(res, 401, { error: 'Yetkisiz istek' });
        return;
      }

      if (req.method === 'GET' && path === '/vault/entries') {
        await mkdir(vaultDir, { recursive: true });
        const files = await readdir(vaultDir);
        const entries: Record<string, string> = {};
        for (const name of files) {
          if (!name.endsWith('.enc')) continue;
          const id = name.slice(0, -4);
          if (!UUID_RE.test(id)) continue;
          const buf = await readFile(join(vaultDir, name));
          entries[id.toLowerCase()] = sha256Hex(buf);
        }
        sendJson(res, 200, { entries });
        return;
      }

      if (path === '/vault/meta') {
        const metaPath = join(vaultDir, 'meta.json');
        if (req.method === 'GET') {
          const existing = await readFileIfExists(metaPath);
          if (!existing) {
            sendJson(res, 404, { error: 'Bulunamadı' });
            return;
          }
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            ETag: `"${existing.sha}"`,
          });
          res.end(existing.text);
          return;
        }
        if (req.method === 'PUT') {
          await handlePut(req, res, metaPath);
          return;
        }
      }

      if (path.startsWith('/vault/entries/')) {
        const id = path.slice('/vault/entries/'.length);
        if (!UUID_RE.test(id)) {
          sendJson(res, 400, { error: 'Geçersiz kayıt kimliği' });
          return;
        }
        const entryPath = join(vaultDir, `${id.toLowerCase()}.enc`);

        if (req.method === 'GET') {
          const existing = await readFileIfExists(entryPath);
          if (!existing) {
            sendJson(res, 404, { error: 'Bulunamadı' });
            return;
          }
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            ETag: `"${existing.sha}"`,
          });
          res.end(existing.text);
          return;
        }

        if (req.method === 'PUT') {
          await handlePut(req, res, entryPath);
          return;
        }

        if (req.method === 'DELETE') {
          const existing = await readFileIfExists(entryPath);
          if (!existing) {
            sendJson(res, 404, { error: 'Bulunamadı' });
            return;
          }
          const ifMatch = req.headers['if-match']?.toString().replace(/^"|"$/g, '');
          if (ifMatch !== undefined && existing.sha !== ifMatch) {
            sendJson(res, 409, { error: 'Sürüm çakışması' });
            return;
          }
          await unlink(entryPath);
          res.writeHead(204);
          res.end();
          return;
        }
      }

      sendJson(res, 404, { error: 'Bilinmeyen uç nokta' });
    })().catch((err: unknown) => {
      if ((err as Error).message === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { error: 'İstek boyutu çok büyük' });
        return;
      }
      sendJson(res, 500, { error: 'Sunucu hatası' });
    });
  });
}

export async function startDesktopServer(opts: DesktopServerOptions): Promise<{ server: Server; url: string }> {
  const host = opts.host ?? '127.0.0.1';
  const port = opts.port ?? 43110;
  if (!opts.token.trim()) throw new Error('A pairing key is required. Create one with: opw key generate');
  const server = createDesktopServer({ ...opts, port });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve());
  });
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  return { server, url: `http://${host}:${actualPort}` };
}
