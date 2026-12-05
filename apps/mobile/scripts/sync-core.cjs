/**
 * EAS yalnızca apps/mobile klasörünü yükler; paylaşılan çekirdek (depo kökündeki src/core) gitmez.
 * Bu betik çekirdeği apps/mobile/shared-core içine kopyalar. metro.config.js depo kökü yoksa
 * (EAS sunucusunda) bu kopyayı kullanır. Bulut derlemesinden önce çalıştırılır.
 */
const fs = require('fs');
const path = require('path');

const src = path.resolve(__dirname, '../../../src/core');
const dst = path.resolve(__dirname, '../shared-core');

fs.rmSync(dst, { recursive: true, force: true });
fs.cpSync(src, dst, {
  recursive: true,
  filter: (p) => !/\.test\.ts$/.test(p) && !p.includes(`${path.sep}__tests__`),
});
console.log(`core kopyalandı → ${path.relative(process.cwd(), dst)}`);
