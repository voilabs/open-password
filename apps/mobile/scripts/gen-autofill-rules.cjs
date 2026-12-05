/**
 * Autofill eşleştirme kuralları tek kaynaktan: src/core/url.ts içindeki MULTI_PART_SUFFIXES
 * listesini iOS uzantısı (Swift) ve Android servisi (Kotlin) için koda dönüştürür.
 * Çalıştır: npm run autofill:rules  (url.ts değişince)
 */
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'src', 'core', 'url.ts'), 'utf8');
const m = src.match(/MULTI_PART_SUFFIXES = new Set\(\[([\s\S]*?)\]\)/);
if (!m) throw new Error('MULTI_PART_SUFFIXES bulunamadı');
const list = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]);

const header = '// OTOMATİK ÜRETİLDİ: scripts/gen-autofill-rules.cjs (kaynak: src/core/url.ts) — elle düzenleme.';
const swift = `${header}
let MULTI_PART_SUFFIXES: Set<String> = [
${list.map((s) => `  "${s}",`).join('\n')}
]
`;
const kotlin = `${header}
package app.openpassword.autofill

internal val MULTI_PART_SUFFIXES: Set<String> = setOf(
${list.map((s) => `  "${s}",`).join('\n')}
)
`;
fs.writeFileSync(path.join(__dirname, '..', 'targets', 'autofill', 'Suffixes.generated.swift'), swift);
fs.writeFileSync(path.join(__dirname, '..', 'modules', 'op-autofill', 'android', 'src', 'main', 'java', 'app', 'openpassword', 'autofill', 'Suffixes.generated.kt'), kotlin);
console.log(`${list.length} sonek yazıldı`);

// Paylaşılan Swift çekirdeğini uygulama modülüne kopyala (uzantı ve modül aynı kodu derler).
const T = path.join(__dirname, '..', 'targets', 'autofill');
const M = path.join(__dirname, '..', 'modules', 'op-autofill', 'ios');
for (const f of ['AutofillShared.swift', 'Suffixes.generated.swift']) {
  const body = fs.readFileSync(path.join(T, f), 'utf8');
  fs.writeFileSync(path.join(M, f), `// KOPYA — kaynak: targets/autofill/${f} (npm run autofill:rules). Elle düzenleme.\n${body}`);
}
console.log('Swift çekirdeği modüle kopyalandı');
