import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { crx } from '@crxjs/vite-plugin';
import { fileURLToPath } from 'node:url';
import manifest from './src/manifest.json';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here('.'),
  plugins: [react(), crx({ manifest })],
  resolve: {
    alias: {
      '@core': here('../../src/core'),
      '@ext': here('./src'),
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    outDir: here('./dist'),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        inline: here('./src/inline/index.html'),
        options: here('./src/options/index.html'),
        vault: here('./src/options/vault.html'),
      },
    },
  },
  // Paylaşılan çekirdek (src/core) bu klasörün dışında; dev sunucusunun okumasına izin ver.
  server: { port: 5173, strictPort: true, fs: { allow: [here('../..')] } },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
