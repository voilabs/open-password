import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const root = new URL('../public/_locales/', import.meta.url);
const codes = (await (await import('node:fs/promises')).readdir(root, { withFileTypes: true }))
  .filter((item) => item.isDirectory()).map((item) => item.name).filter((code) => code !== 'tr');
const paragraphs = [
  'Open Password stores passwords, passkeys and two-factor codes in a vault encrypted on your device. No Open Password account is required.',
  'Choose your storage: this browser, your private GitHub repository, your GitLab project, your WebDAV server, or the Open Password desktop app on the same computer.',
  'Fill logins; save and update accounts; generate strong passwords; use passkeys; capture 2FA QR codes from the screen; search multiple vaults; review password health; import, export and synchronize encrypted data.',
  'Your vault is encrypted on your device with AES-256-GCM and a key derived from your master password using PBKDF2-SHA256. Storage providers receive only encrypted vault files. The developer cannot recover your master password. Plaintext exports contain sensitive information.',
  'The extension uses site access for autofill and save suggestions. You trigger QR capture, which is processed locally. There is no developer-operated vault database or analytics. Desktop sharing works on the same computer; use your storage provider for cross-device synchronization.',
  'Privacy policy and source code are available at the links below. Open Password is open source under the MIT license and has not been independently security audited.'
];
const out = new URL('./listings/', import.meta.url);
await mkdir(out, { recursive: true });
for (const code of codes) {
  const target = code.replace('_', '-');
  const translated = [];
  for (const paragraph of paragraphs) {
    const url = new URL('https://translate.googleapis.com/translate_a/single');
    for (const [key, value] of Object.entries({ client: 'gtx', sl: 'en', tl: target, dt: 't', q: paragraph })) url.searchParams.set(key, value);
    let response;
    for (let attempt = 0; attempt < 4; attempt++) {
      response = await fetch(url);
      if (response.ok) break;
      await new Promise((resolve) => setTimeout(resolve, (attempt + 1) * 1500));
    }
    if (!response.ok) throw new Error(`${code}: ${response.status}`);
    const data = await response.json();
    translated.push(data[0].map((part) => part[0]).join(''));
  }
  translated.push('https://www.open-password.com/privacy\nhttps://github.com/voilabs/open-password');
  const name = JSON.parse(await readFile(new URL(`${code}/messages.json`, root), 'utf8')).extName.message;
  if (name !== 'Open Password' || translated.some((p) => !p.trim())) throw new Error(`${code}: validation failed`);
  await writeFile(new URL(`${code}.txt`, out), translated.join('\n\n') + '\n');
  process.stdout.write(`${code}\n`);
}
