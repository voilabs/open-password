// Yalnızca geliştirme: sayfa içi kartların galerisi (crx eklentisi olmadan; o, HTML betiklerini yeniden yazıyor).
// Çalıştırma: npx vite --config dev/vite.config.ts → http://localhost:5174/dev/gallery.html
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  root: here('..'),
  plugins: [react()],
  resolve: { alias: { '@core': here('../../../src/core'), '@ext': here('../src') } },
  server: { port: 5174, strictPort: true, fs: { allow: [here('../../..')] } },
});
