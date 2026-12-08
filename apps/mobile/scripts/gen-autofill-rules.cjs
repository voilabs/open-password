/**
 * Autofill eşleştirme kuralları tek kaynaktan: src/core/psl.generated.ts (Public Suffix List,
 * scripts/gen-psl.mjs üretir) iOS uzantısı (Swift) ve Android servisi (Kotlin) için koda dönüşür.
 * Çalıştır: npm run autofill:rules  (PSL yenilenince)
 */
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'src', 'core', 'psl.generated.ts'), 'utf8');
const m = src.match(/export const PSL_RULES = ("(?:[^"\\]|\\.)*");/);
const v = src.match(/export const PSL_VERSION = ("[^"]*");/);
if (!m || !v) throw new Error('PSL_RULES bulunamadı');
const rules = JSON.parse(m[1]);
if (!/^[a-z0-9.!*\n-]+$/.test(rules)) throw new Error('Beklenmeyen PSL karakteri');
// JVM sabit havuzu bir dizgede 65535 baytı geçemez; parçalara böl (satır sınırında)
const chunks = [];
let cur = '';
for (const line of rules.split('\n')) {
  if (cur.length + line.length + 1 > 30000) { chunks.push(cur); cur = ''; }
  cur += (cur ? '\n' : '') + line;
}
if (cur) chunks.push(cur);
const lit = (c) => JSON.stringify(c);

const header = `// OTOMATİK ÜRETİLDİ: scripts/gen-autofill-rules.cjs (kaynak: src/core/psl.generated.ts, PSL ${JSON.parse(v[1])}) — elle düzenleme.`;
const swift = `${header}
let PSL_RULES: Set<String> = Set([
${chunks.map((c) => `  ${lit(c)},`).join('\n')}
].joined(separator: "\\n").split(separator: "\\n").map(String.init))
`;
const kotlin = `${header}
package app.openpassword.autofill

internal val PSL_RULES: Set<String> by lazy {
  listOf(
${chunks.map((c) => `    ${lit(c)},`).join('\n')}
  ).joinToString("\\n").split('\\n').toHashSet()
}
`;
fs.writeFileSync(path.join(__dirname, '..', 'targets', 'autofill', 'Suffixes.generated.swift'), swift);
fs.writeFileSync(path.join(__dirname, '..', 'modules', 'op-autofill', 'android', 'src', 'main', 'java', 'app', 'openpassword', 'autofill', 'Suffixes.generated.kt'), kotlin);
console.log(`${rules.split('\n').length} PSL kuralı ${chunks.length} parça halinde yazıldı`);

// Paylaşılan Swift çekirdeğini uygulama modülüne kopyala (uzantı ve modül aynı kodu derler).
const T = path.join(__dirname, '..', 'targets', 'autofill');
const M = path.join(__dirname, '..', 'modules', 'op-autofill', 'ios');
for (const f of ['AutofillShared.swift', 'Suffixes.generated.swift']) {
  const body = fs.readFileSync(path.join(T, f), 'utf8');
  fs.writeFileSync(path.join(M, f), `// KOPYA — kaynak: targets/autofill/${f} (npm run autofill:rules). Elle düzenleme.\n${body}`);
}
console.log('Swift çekirdeği modüle kopyalandı');
