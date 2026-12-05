import { defineConfig } from 'vitest/config';

// Kök testler: paylaşılan çekirdek + masaüstü sunucusu. Eklenti testleri apps/extension içinde.
export default defineConfig({
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
