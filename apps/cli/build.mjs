import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
// The CLI ships as one file: node 22+ and nothing else
await build({ absWorkingDir: root, entryPoints: ['apps/cli/src/main.ts'], outfile: 'apps/cli/dist/open-password.mjs', bundle: true, platform: 'node', target: 'node22', format: 'esm', banner: { js: '#!/usr/bin/env node' }, legalComments: 'none' });
console.log('CLI built: apps/cli/dist/open-password.mjs');
