// Tüm dil dosyalarını en.json ile karşılaştırır: eksik ve fazla anahtarları listeler.
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'src', 'i18n', 'locales');
const base = JSON.parse(fs.readFileSync(path.join(dir, 'en.json'), 'utf8'));
let bad = false;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json') && x !== 'en.json')) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const missing = Object.keys(base).filter((k) => !(k in d));
  const extra = Object.keys(d).filter((k) => !(k in base));
  if (extra.length) bad = true; // eksik anahtar İngilizceye düşer, fazla anahtar hatadır
  console.log(`${f}: ${missing.length} eksik${missing.length ? ' → ' + missing.join(', ') : ''}; ${extra.length} fazla${extra.length ? ' → ' + extra.join(', ') : ''}`);
}
process.exit(bad ? 1 : 0);
