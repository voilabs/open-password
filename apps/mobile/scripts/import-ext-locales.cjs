/**
 * Eklentinin çevirilerini (apps/extension/public/_locales/<kod>/messages.json) mobil
 * i18next dosyalarına aktarır: src/i18n/locales/<kod>.json
 *
 *  - IMPORT listesindeki anahtarlar eklentiyle aynı adla gelir.
 *  - Mobilin kendi anahtarları, İngilizce metni birebir aynı olan eklenti anahtarından çevrilir.
 *  - Eşleşmeyen anahtarlar yazılmaz; i18next bunları İngilizceye düşürür.
 *  - Eklentinin $1 / $NAME$ yer tutucuları {{p1}} biçimine çevrilir (useT('k', 'x') → p1).
 *  - tr.json ve en.json'daki elle yazılmış mobil metinler korunur.
 *
 * Çalıştır: npm run i18n:import
 */
const fs = require('fs');
const path = require('path');

const EXT = path.join(__dirname, '..', '..', 'extension', 'public', '_locales');
const OUT = path.join(__dirname, '..', 'src', 'i18n', 'locales');

/** Eklentiden olduğu gibi alınan anahtarlar (çoklu kasa, boşaltma sihirbazı, e-posta, geçiş anahtarları, dil). */
const IMPORT = [
  'cancel', 'delete',
  'vaultDefaultName', 'errVaultDefaultRemove', 'vaultsTitle', 'vaultsAdd', 'vaultsAddHint', 'vaultsNamePlaceholder',
  'vaultsRemove', 'vaultsRemoveConfirm', 'vaultsRename', 'vaultsNotSetUp', 'vaultsCancelAdd', 'vaultsActive', 'inlineVault',
  'vaultsAll', 'vaultsOpen', 'vaultsLocked', 'vaultsCount', 'vaultsSwitchTo', 'vaultsSettingsDesc', 'vaultsBehavior',
  'vaultsDefault', 'vaultsMakeDefault',
  'emptyVaultTitle', 'emptyVaultDesc', 'emptyVaultButton', 'emptyStepWarn', 'emptyStepName', 'emptyStepPassword',
  'emptyWarn1', 'emptyWarn2', 'emptyWarn3', 'emptyTypeName', 'emptyEnterPassword', 'emptyNext', 'emptyConfirm',
  'emptyNameMismatch', 'emptyVaultDone', 'settingsDangerZone',
  'settingsKeepVaultsTitle', 'settingsKeepVaultsDesc',
  'detailEmail', 'editorPasskeysLabel', 'editorPasskeysHint', 'editorPasskeysEmpty', 'editorPasskeyRemove',
  'editorPasskeyRemoveMsg', 'editorPasskeyAdd',
  'settingsLanguage',
  'dupTitle', 'dupDescription', 'dupMaybeTitle', 'dupMaybeDescription', 'dupDifferentPasskeys', 'dupKeepLabel', 'dupMerge', 'dupNone',
  'dupSuggestions', 'dupMergeAll', 'dupMergeAllMessage', 'dupKeepBy', 'dupByUsed', 'dupByChanged', 'dupNoUse',
  'dupConfirmTitle', 'dupConfirmMessage', 'inlineNoUsername', 'inlinePasskeyCount',
];

const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const norm = (s) => s.trim().replace(/[….:]+$/, '').toLowerCase();

/** "$NAME$" → placeholder içeriği ("$1"), sonra "$1" → "{{p1}}" */
function convert(entry) {
  let m = entry.message;
  for (const [name, ph] of Object.entries(entry.placeholders ?? {})) {
    m = m.split(`$${name}$`).join(ph.content).split(`$${name.toUpperCase()}$`).join(ph.content);
  }
  return m.replace(/\$(\d)/g, '{{p$1}}');
}

const extEn = read(path.join(EXT, 'en', 'messages.json'));
const mobEnPath = path.join(OUT, 'en.json');
const mobEn = read(mobEnPath);

// Mobil anahtar → eklenti anahtarı (İngilizce metin eşleşmesiyle)
const byValue = new Map();
for (const [k, v] of Object.entries(extEn)) if (!byValue.has(norm(v.message))) byValue.set(norm(v.message), k);
const mapping = {};
for (const [k, v] of Object.entries(mobEn)) {
  if (IMPORT.includes(k)) continue;
  const ek = byValue.get(norm(v));
  if (ek) mapping[k] = ek;
}

// en.json: mobil metinler + yeni anahtarlar
for (const k of IMPORT) if (!(k in mobEn)) mobEn[k] = convert(extEn[k]);
fs.writeFileSync(mobEnPath, JSON.stringify(mobEn, null, 2) + '\n');

let count = 0;
for (const dir of fs.readdirSync(EXT)) {
  if (dir === 'en') continue;
  const code = dir.replace('_', '-');
  const ext = read(path.join(EXT, dir, 'messages.json'));
  const outPath = path.join(OUT, `${code}.json`);
  const prev = fs.existsSync(outPath) ? read(outPath) : {};
  const out = {};
  for (const k of Object.keys(mobEn)) {
    const ek = IMPORT.includes(k) ? k : mapping[k];
    const fromExt = ek && ext[ek] ? convert(ext[ek]) : undefined;
    // Elle yazılmış mobil çeviri varsa (ör. tr) korunur; yeni anahtarlar eklentiden gelir.
    const v = prev[k] ?? fromExt;
    if (v !== undefined) out[k] = v;
  }
  fs.writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n');
  count++;
}
console.log(`${count} dil yazıldı · ${Object.keys(mapping).length} mobil anahtar eklentiden eşlendi · ${IMPORT.length} anahtar aktarıldı`);

// Dil kaydı (Metro statik require ister) → src/i18n/languages.generated.ts
const LABELS = {
  am: 'አማርኛ', ar: 'العربية', bg: 'Български', bn: 'বাংলা', ca: 'Català', cs: 'Čeština', da: 'Dansk', de: 'Deutsch',
  el: 'Ελληνικά', en: 'English', 'en-AU': 'English (Australia)', 'en-GB': 'English (UK)', 'en-US': 'English (US)',
  es: 'Español', 'es-419': 'Español (Latinoamérica)', et: 'Eesti', fa: 'فارسی', fi: 'Suomi', fil: 'Filipino',
  fr: 'Français', gu: 'ગુજરાતી', he: 'עברית', hi: 'हिन्दी', hr: 'Hrvatski', hu: 'Magyar', id: 'Bahasa Indonesia',
  it: 'Italiano', ja: '日本語', kn: 'ಕನ್ನಡ', ko: '한국어', lt: 'Lietuvių', lv: 'Latviešu', ml: 'മലയാളം', mr: 'मराठी',
  ms: 'Bahasa Melayu', nl: 'Nederlands', no: 'Norsk', pl: 'Polski', 'pt-BR': 'Português (Brasil)',
  'pt-PT': 'Português (Portugal)', ro: 'Română', ru: 'Русский', sk: 'Slovenčina', sl: 'Slovenščina', sr: 'Српски',
  sv: 'Svenska', sw: 'Kiswahili', ta: 'தமிழ்', te: 'తెలుగు', th: 'ไทย', tr: 'Türkçe', uk: 'Українська',
  vi: 'Tiếng Việt', 'zh-CN': '简体中文', 'zh-TW': '繁體中文',
};
const codes = fs.readdirSync(OUT).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
const ident = (c) => 'L_' + c.replace(/-/g, '_');
const ts = [
  '// OTOMATİK ÜRETİLDİ: scripts/import-ext-locales.cjs — elle düzenleme.',
  ...codes.map((c) => `import ${ident(c)} from './locales/${c}.json';`),
  '',
  'export const GENERATED_LANGUAGES = {',
  ...codes.map((c) => `  '${c}': { label: ${JSON.stringify(LABELS[c] ?? c)}, messages: ${ident(c)} as Partial<typeof L_en> },`),
  '} as const;',
  '',
].join('\n');
fs.writeFileSync(path.join(__dirname, '..', 'src', 'i18n', 'languages.generated.ts'), ts);
