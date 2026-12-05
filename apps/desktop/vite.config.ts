import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  resolve: { alias: { '@core': fileURLToPath(new URL('../../src/core', import.meta.url)) } },
  server: { port: 1420, strictPort: true, fs: { allow: ['../..'] }, watch: { ignored: ['**/src-tauri/**'] } },
  build: { target: 'es2022', outDir: 'dist', emptyOutDir: true },
});
