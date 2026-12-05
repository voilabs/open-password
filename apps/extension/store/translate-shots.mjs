import { readFile, writeFile, readdir } from 'node:fs/promises';
const folder = new URL('./', import.meta.url);
const html = await readFile(new URL('shots.html', folder), 'utf8');
const block = html.split('const tr = {')[1].split('\n };')[0];
const keys = [...block.matchAll(/'([^']+)':/g)].map((match) => match[1]);
if (keys.length < 40) throw new Error(`Unexpected key count: ${keys.length}`);
const codes = (await readdir(new URL('../public/_locales/', import.meta.url), { withFileTypes: true }))
  .filter((entry) => entry.isDirectory()).map((entry) => entry.name).filter((code) => code !== 'tr');
const translations = {};
for (const code of codes) {
  const url = new URL('https://translate.googleapis.com/translate_a/single');
  for (const [key, value] of Object.entries({ client: 'gtx', sl: 'en', tl: code.replace('_', '-'), dt: 't', q: keys.join('\n###\n') })) url.searchParams.set(key, value);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${code}: HTTP ${response.status}`);
  const translated = (await response.json())[0].map((part) => part[0]).join('').split(/\n###\n/);
  if (translated.length !== keys.length) throw new Error(`${code}: expected ${keys.length}, got ${translated.length}`);
  translations[code] = Object.fromEntries(keys.map((key, index) => [key, translated[index].trim()]));
  for (const key of ['Open Password', 'GitHub', 'GitLab', 'WebDAV', 'TOTP', 'AES-GCM', 'PBKDF2']) {
    if (key in translations[code]) translations[code][key] = key;
  }
  process.stdout.write(`${code}\n`);
}
await writeFile(new URL('translations.js', folder), `window.STORE_TRANSLATIONS = ${JSON.stringify(translations)};\n`);
