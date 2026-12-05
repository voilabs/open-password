import { build } from 'esbuild';
import { rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
// Two commands over one shared chunk: open-password opens the interface, opw runs commands.
// Node 22+ and nothing else; no runtime dependencies.
await rm(new URL('./dist', import.meta.url), { recursive: true, force: true });
await build({
  absWorkingDir: root,
  entryPoints: { 'open-password': 'apps/cli/src/main.ts', opw: 'apps/cli/src/opw.ts' },
  outdir: 'apps/cli/dist', outExtension: { '.js': '.mjs' }, chunkNames: 'lib/[name]-[hash]',
  bundle: true, splitting: true, platform: 'node', target: 'node22', format: 'esm',
  banner: { js: '#!/usr/bin/env node' }, legalComments: 'none', minifySyntax: true,
});
console.log('CLI built: apps/cli/dist/open-password.mjs, apps/cli/dist/opw.mjs');
