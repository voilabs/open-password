/**
 * Open Password test sitesi — bağımlılıksız küçük statik sunucu.
 *
 *   npm run test-site   →  http://localhost:8787
 *
 * Neden sunucu? Eklentinin içerik betikleri (autofill, kaydetme, passkey)
 * yalnızca https:// ve http://localhost sayfalarında çalışır; file:// açılmaz.
 * WebAuthn (passkey) de "localhost" üzerinde güvenli bağlam sayılır.
 */

import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT ?? 8787);
const require = createRequire(import.meta.url);

// QR üretici (qrcode paketini tarayıcı için tek dosyaya paketle; internet gerekmez)
const qrBundle = (
  await build({
    entryPoints: [require.resolve('qrcode/lib/browser.js')],
    bundle: true,
    format: 'iife',
    globalName: 'QRCode',
    write: false,
    minify: true,
  })
).outputFiles[0].text;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml' };

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
  if (url.pathname === '/vendor/qrcode.js') {
    res.writeHead(200, { 'content-type': TYPES['.js'] });
    return res.end(qrBundle);
  }
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT) || file.endsWith('server.mjs')) {
    res.writeHead(403);
    return res.end();
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end('Bulunamadı');
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`\n  Open Password test sitesi →  http://localhost:${PORT}\n`);
});
