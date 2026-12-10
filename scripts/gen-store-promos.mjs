#!/usr/bin/env node
// Renders the Chrome Web Store promo images into docs/store/chrome-web-store/:
//   small-promo-440x280.png   (small promo tile)
//   marquee-1400x560.png      (marquee promo tile)
// Uses the website's halftone eye (apps/web/src/components/Halftone.tsx), the extension's bundled
// fonts and the site palette. Needs Chrome/Chromium (CHROME=path overrides the lookup) and Python
// with Pillow to strip the alpha channel: the store wants 24-bit PNGs.
//
//   node scripts/gen-store-promos.mjs
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { transformSync } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = join(root, 'docs/store/chrome-web-store');
const fonts = pathToFileURL(join(root, 'apps/extension/src/ui/fonts')).href;
const icon = pathToFileURL(join(root, 'apps/extension/public/icons/icon-128.png')).href;

// the pure dot-sampling half of Halftone.tsx (everything before the React component)
const source = readFileSync(join(root, 'apps/web/src/components/Halftone.tsx'), 'utf8');
const pure = source.slice(0, source.indexOf('const EASE')).replace(/^import .*$/gm, '');
const { code } = transformSync(pure, { loader: 'ts', format: 'esm' });
const { EYE } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);

const C = {
  paper: 'oklch(90.5% 0.004 286)',
  ink: 'oklch(15% 0.01 286)',
  muted: 'oklch(38% 0.01 286)',
  accent: 'oklch(41% 0.27 286)',
  accentInk: 'oklch(99% 0.006 295)',
  accentMuted: 'oklch(86% 0.07 292)',
};

function eye(width, x, y) {
  const dots = EYE.map(([cx, cy, r, kind]) => kind
    ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.accentInk}"/>`
    : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${C.accentMuted}" fill-opacity="0.4"/>`).join('');
  return `<svg viewBox="0 0 680 400" width="${width}" style="position:absolute;left:${x}px;top:${y}px">${dots}</svg>`;
}

const base = `
@font-face { font-family: 'Instrument Sans'; src: url('${fonts}/InstrumentSans-400.ttf'); font-weight: 400; }
@font-face { font-family: 'Instrument Sans'; src: url('${fonts}/InstrumentSans-500.ttf'); font-weight: 500; }
@font-face { font-family: 'Bricolage Grotesque'; src: url('${fonts}/BricolageGrotesque-500.ttf'); font-weight: 500; }
@font-face { font-family: 'Bricolage Grotesque'; src: url('${fonts}/BricolageGrotesque-600.ttf'); font-weight: 600; }
@font-face { font-family: 'JetBrains Mono'; src: url('${fonts}/JetBrainsMono-400.ttf'); font-weight: 400; }
* { margin: 0; box-sizing: border-box; }
html, body { overflow: hidden; }
body { position: relative; font-family: 'Instrument Sans', sans-serif; -webkit-font-smoothing: antialiased; }
.display { font-family: 'Bricolage Grotesque', sans-serif; font-weight: 500; letter-spacing: -0.04em; line-height: 0.92; }
.mono { font-family: 'JetBrains Mono', monospace; }
`;

// 440x280: one accent field, the name, one line, the eye
const small = `<!doctype html><html><head><meta charset="utf-8"><style>${base}
body { width: 440px; height: 280px; background: ${C.accent}; color: ${C.accentInk}; }
.wrap { position: absolute; left: 28px; top: 28px; right: 28px; bottom: 28px; display: flex; flex-direction: column; }
.brand { display: flex; align-items: center; gap: 10px; }
.brand img { width: 34px; height: 34px; border-radius: 8px; box-shadow: 0 0 0 1px oklch(86% 0.07 292 / 0.35); }
.brand span { font-size: 13px; opacity: .85; letter-spacing: .02em; }
h1 { margin-top: auto; font-size: 54px; }
p { margin-top: 12px; font-size: 16px; line-height: 1.3; color: ${C.accentMuted}; max-width: 230px; }
</style></head><body>
${eye(300, 190, 6)}
<div class="wrap">
  <div class="brand"><img src="${icon}"><span class="mono">open source</span></div>
  <h1 class="display">Open<br>Password</h1>
  <p>Free password manager. Encrypted on your device.</p>
</div>
</body></html>`;

// 1400x560: paper on the left with the pitch and three facts, accent panel with the eye on the right
const fact = (n, label) => `<div class="fact"><div class="rule"></div><dt class="display">${n}</dt><dd>${label}</dd></div>`;
const marquee = `<!doctype html><html><head><meta charset="utf-8"><style>${base}
body { width: 1400px; height: 560px; background: ${C.paper}; color: ${C.ink}; }
.left { position: absolute; left: 72px; top: 64px; bottom: 64px; width: 720px; display: flex; flex-direction: column; }
.brand { display: flex; align-items: center; gap: 14px; }
.brand img { width: 48px; height: 48px; border-radius: 11px; }
.brand > span:not(.tag) { font-size: 22px; font-family: 'Bricolage Grotesque'; font-weight: 600; letter-spacing: -0.02em; }
.tag { margin-left: 6px; border: 1px solid oklch(15% 0.01 286 / 0.2); padding: 6px 10px; font-family: 'JetBrains Mono', monospace; font-weight: 400; font-size: 13px; letter-spacing: 0; color: ${C.muted}; }
h1 { margin-top: 44px; font-size: 92px; }
p { margin-top: 26px; font-size: 22px; line-height: 1.45; color: ${C.muted}; max-width: 600px; }
dl { margin-top: auto; display: grid; grid-template-columns: repeat(3, 1fr); gap: 32px; }
.fact { position: relative; padding-top: 14px; }
.rule { position: absolute; top: 0; left: 0; right: 0; height: 1px; background: oklch(15% 0.01 286 / 0.15); }
dt { font-size: 30px; font-weight: 600; letter-spacing: -0.022em; line-height: 1; }
dd { margin: 6px 0 0; font-size: 15px; color: ${C.muted}; }
.panel { position: absolute; right: 0; top: 0; bottom: 0; width: 520px; background: ${C.accent}; }
</style></head><body>
<div class="panel">${eye(440, 40, 151)}</div>
<div class="left">
  <div class="brand"><img src="${icon}"><span>Open Password</span><span class="tag mono">free · open source</span></div>
  <h1 class="display">Your passwords,<br>seen by no one.</h1>
  <p>A free, open-source password manager. Everything is encrypted on your device before it syncs anywhere.</p>
  <dl>${fact('AES-256', 'encrypted on device')}${fact('Zero-knowledge', 'no account, no tracking')}${fact('2FA + passkeys', 'built into autofill')}</dl>
</div>
</body></html>`;

const chrome = process.env.CHROME || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].find(existsSync);
if (!chrome) throw new Error('Chrome not found; set CHROME=/path/to/chrome');

mkdirSync(out, { recursive: true });
const work = join(tmpdir(), `op-promos-${process.pid}`);
mkdirSync(work, { recursive: true });
for (const [name, html, w, h] of [['small-promo-440x280', small, 440, 280], ['marquee-1400x560', marquee, 1400, 560]]) {
  const page = join(work, `${name}.html`);
  const raw = join(work, `${name}.png`);
  writeFileSync(page, html);
  execFileSync(chrome, ['--headless=new', '--lang=en-US', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    `--user-data-dir=${join(work, 'profile')}`, '--allow-file-access-from-files', '--virtual-time-budget=3000',
    `--window-size=${w},${h}`, `--screenshot=${raw}`, pathToFileURL(page).href], { stdio: 'ignore' });
  // 24-bit RGB, exact size, no alpha channel
  execFileSync('python', ['-c', `import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB')
assert im.size == (int(sys.argv[3]), int(sys.argv[4])), im.size
im.save(sys.argv[2], optimize=True)`, raw, join(out, `${name}.png`), String(w), String(h)], { stdio: 'inherit' });
  console.log(`docs/store/chrome-web-store/${name}.png`);
}
rmSync(work, { recursive: true, force: true });
