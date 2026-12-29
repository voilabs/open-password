#!/usr/bin/env node
// Renders every logo and app icon from the vector mark in scripts/logo.mjs:
//   website, and inside every app     the bare mark
//   extension icon, website favicon   the mark in a white ring
//   desktop and mobile app icons      the mark on a white tile
// Needs the dependencies of apps/web (sharp) and apps/desktop (the Tauri CLI).
//
//   node scripts/gen-logo.mjs && node scripts/gen-store-promos.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { logoSvg, placedSvg } from './logo.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const sharp = createRequire(join(root, 'apps/web/package.json'))('sharp');
const png = (svg, size, { opaque = false } = {}) => {
  // draw at the target size, so small icons stay sharp
  const box = Number(/viewBox="\S+ \S+ (\S+)/.exec(svg)[1]);
  const image = sharp(Buffer.from(svg), { density: Math.min(2400, Math.max(1, (72 * size) / box)) }).resize(size, size);
  return (opaque ? image.flatten({ background: '#ffffff' }) : image).png({ compressionLevel: 9 }).toBuffer();
};
const save = async (file, svg, size, options) => {
  writeFileSync(join(root, file), await png(svg, size, options));
  console.log(file);
};

const mark = logoSvg();
const disc = '<circle cx="256" cy="256" r="233" fill="#fff"/>';
const ring = placedSvg({ background: disc });
const ringTight = placedSvg({ background: disc, viewBox: '23 23 466 466' }); // no margin: small sizes need every pixel
const tile = placedSvg({ background: '<rect width="512" height="512" rx="100" fill="#fff"/>' });
const square = placedSvg({ background: '<rect width="512" height="512" fill="#fff"/>' });

// website
await save('apps/web/public/logo.png', mark, 512);
// the favicon wears the extension's white ring, so it stays visible on dark tabs
writeFileSync(join(root, 'apps/web/public/favicon.svg'), `${ringTight}\n`);
await save('apps/web/public/apple-touch-icon.png', square, 180, { opaque: true });
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((s) => png(ringTight, s)));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
images.forEach((data, i) => {
  const at = 6 + 16 * i;
  head.writeUInt8(sizes[i], at);
  head.writeUInt8(sizes[i], at + 1);
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(data.length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += data.length;
});
writeFileSync(join(root, 'apps/web/public/favicon.ico'), Buffer.concat([head, ...images]));

// inside the apps: always the same logo as the website
for (const file of ['apps/extension/src/ui/logo.png', 'apps/desktop/web/assets/logo.png', 'apps/mobile/assets/logo.png']) await save(file, mark, 512);

// extension
for (const size of [16, 32, 48]) await save(`apps/extension/public/icons/icon-${size}.png`, ringTight, size);
await save('apps/extension/public/icons/icon-128.png', ring, 128); // the Chrome Web Store wants a margin
await save('apps/extension/store/icon.png', ring, 128);
await save('apps/extension/src/ui/field-icon.png', ringTight, 48);

// mobile: iOS rounds the corners itself and refuses transparency; Android masks to its own shape, so
// the mark stays inside the 66/108 safe zone
await save('apps/mobile/assets/icon.png', square, 1024, { opaque: true });
await save('apps/mobile/assets/android-icon-foreground.png', placedSvg({ diameter: 292 }), 1024);
await save('apps/mobile/assets/android-icon-monochrome.png', placedSvg({ diameter: 292, color: '#fff' }), 1024);

// desktop
const work = mkdtempSync(join(tmpdir(), 'op-logo-'));
try {
  const source = join(work, 'icon.png');
  writeFileSync(source, await png(tile, 1024));
  const desktop = join(root, 'apps/desktop');
  const tauri = createRequire(join(desktop, 'package.json')).resolve('@tauri-apps/cli/tauri.js');
  execFileSync(process.execPath, [tauri, 'icon', source, '-o', join(desktop, 'src-tauri/icons')], { cwd: desktop, stdio: ['ignore', 'ignore', 'inherit'] });
  console.log('apps/desktop/src-tauri/icons');
} finally {
  rmSync(work, { recursive: true, force: true });
}
