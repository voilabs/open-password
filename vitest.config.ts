import { defineConfig } from 'vitest/config';

// Kök testler: paylaşılan çekirdek + masaüstü sunucusu. Eklenti testleri apps/extension içinde.
export default defineConfig({
  // Argon2id (64 MiB) unlocks take ~1 s each in pure JS, so multi-device tests need more than 5 s.
  test: { environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 30_000 },
});
