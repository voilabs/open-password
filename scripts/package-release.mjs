import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, stat, writeFile, unlink } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(await readFile(join(root, 'apps/extension/dist/manifest.json'), 'utf8'));
const version = manifest.version;
const output = join(root, 'release', `v${version}`);
await mkdir(output, { recursive: true });
const extension = join(output, `open-password-extension-${version}.zip`);
await unlink(extension).catch(error => { if (error.code !== 'ENOENT') throw error; });
if (process.platform === 'win32') {
  execFileSync('powershell.exe', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::CreateFromDirectory($env:OP_RELEASE_SOURCE, $env:OP_RELEASE_ARCHIVE)'], {
    env: { ...process.env, OP_RELEASE_SOURCE: join(root, 'apps/extension/dist'), OP_RELEASE_ARCHIVE: extension }, stdio: 'inherit',
  });
} else {
  execFileSync('zip', ['-q', '-r', extension, '.'], { cwd: join(root, 'apps/extension/dist'), stdio: 'inherit' });
}
await copyFile(join(root, 'apps/cli/dist/open-password.mjs'), join(output, `open-password-cli-${version}.mjs`));
for (const name of ['README.md', 'LICENSE', 'PRIVACY.md']) await copyFile(join(root, name), join(output, name));
const desktopDir = join(root, 'apps/desktop/src-tauri/target/release/bundle');
const frontend = await stat(join(root, 'apps/desktop/dist/index.html')).catch(() => null);
async function collect(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) await collect(path);
    else if (/\.(msi|exe|dmg|deb|rpm|AppImage)$/.test(entry.name)) {
      const info = await stat(path);
      if (frontend && info.mtimeMs < frontend.mtimeMs) {
        console.warn(`Skipped outdated desktop artifact: ${entry.name}`);
        continue;
      }
      await copyFile(path, join(output, entry.name));
    }
  }
}
await collect(desktopDir);
const checksums = [];
for (const name of (await readdir(output)).sort()) {
  if (name === 'SHA256SUMS.txt') continue;
  const hash = createHash('sha256').update(await readFile(join(output, name))).digest('hex');
  checksums.push(`${hash}  ${name}`);
}
await writeFile(join(output, 'SHA256SUMS.txt'), `${checksums.join('\n')}\n`);
console.log(`Release artifacts prepared: ${output}`);
