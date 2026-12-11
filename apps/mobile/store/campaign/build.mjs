import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..');
const output = path.join(here, 'output');
const browserPackage = process.env.PLAYWRIGHT_PACKAGE || 'playwright';
const { chromium } = await import(browserPackage);
const heads = JSON.parse(await fs.readFile(path.join(here, 'headlines.json'), 'utf8'));
const localesDir = path.resolve(here, '../../src/i18n/locales');
const locales = (await fs.readdir(localesDir)).filter(x => x.endsWith('.json')).map(x => x.slice(0, -5));
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const logo = 'data:image/png;base64,' + (await fs.readFile(path.join(root, 'apps/mobile/assets/logo.png'))).toString('base64');
const fontDir = path.join(root, 'apps/extension/store/fonts');
const fonts = await Promise.all(['BricolageGrotesque-600.ttf','InstrumentSans-400.ttf','JetBrainsMono-400.ttf'].map(async f => (await fs.readFile(path.join(fontDir,f))).toString('base64')));
await fs.mkdir(output, { recursive:true });
const missing = [];
const packets = [];
for (const locale of locales) {
  const t = JSON.parse(await fs.readFile(path.join(localesDir, `${locale}.json`), 'utf8'));
  const headline = heads[locale] || (locale.startsWith('en-') ? heads.en : undefined);
  if (!headline || headline.length !== 5) throw Error(`Missing headlines: ${locale}`);
  const keys = ['vaultsTitle','autofillUse','password','length','local'];
  for(const key of keys) if(!t[key]) missing.push(`${locale}:${key}`);
  const subtitles = [`${t.vaultsTitle} · ${t.favorites} · ${t.password}`,t.autofillUse,'TOTP · 2FA',`${t.password} · ${t.length}`,`${t.local} · GitHub · GitLab · WebDAV`];
  const categories = [t.vault,t.autofillTitle,'2FA',t.password,t.storage];
  packets.push({locale, direction:['ar','fa','he'].includes(locale)?'rtl':'ltr', status:'layout-draft-needs-native-captures-and-native-language-review', pages:headline.map((title,i)=>({title,subtitle:subtitles[i],category:categories[i],screenshot:null}))});
}
if (missing.length) throw Error(`Missing localized source strings: ${missing.join(', ')}`);
await fs.writeFile(path.join(output,'localizations.json'), JSON.stringify(packets,null,2));
const csvFields = ['locale','direction', ...Array.from({length:5},(_,i)=>[`title_${i+1}`,`subtitle_${i+1}`,`category_${i+1}`]).flat()];
const cell = x => '"'+String(x).replaceAll('"','""')+'"';
await fs.writeFile(path.join(output,'canva-bulk-create.csv'),'\uFEFF'+[csvFields.map(cell).join(','),...packets.map(p=>[p.locale,p.direction,...p.pages.flatMap(x=>[x.title,x.subtitle,x.category])].map(cell).join(','))].join('\r\n'));

function css(w,h, feature=false) { return `
@font-face{font-family:Display;src:url(data:font/ttf;base64,${fonts[0]})} @font-face{font-family:Body;src:url(data:font/ttf;base64,${fonts[1]})} @font-face{font-family:Mono;src:url(data:font/ttf;base64,${fonts[2]})}
@page{size:${w}px ${h}px;margin:0} *{box-sizing:border-box}html,body{margin:0;background:#101114;font-family:Body,'Segoe UI',sans-serif} .shot{width:${w}px;height:${h}px;position:relative;overflow:hidden;break-after:page;background:#101114;color:#e8e9ee;padding:${w*.075}px;--ink:#e8e9ee;--mute:#9d9faa;--surface:#191a20}.shot:last-child{break-after:auto}.shot.light{background:#e8e9ed;color:#16151c;--ink:#16151c;--mute:#5e5c68;--surface:#d8d7df}.shot.purple{background:#6228e8;color:#fff;--ink:#fff;--mute:#e1d7ff;--surface:#5021bd}.brand{display:flex;align-items:center;gap:${w*.014}px;font-size:${w*.023}px;letter-spacing:-.03em}.brand img{width:${w*.037}px;height:${w*.037}px;object-fit:contain}.brand b{font-weight:500}.edition{margin-inline-start:auto;font-family:Mono,monospace;font-size:${w*.012}px;letter-spacing:.08em;opacity:.55}.copy{position:relative;z-index:3;margin-top:${w*.071}px;max-width:100%}.kicker{display:inline-flex;align-items:center;gap:10px;font-size:${w*.014}px;letter-spacing:.11em;font-weight:600;text-transform:uppercase;color:var(--mute);margin-bottom:${w*.027}px}.kicker:before{content:'';width:7px;height:7px;border-radius:50%;background:#a98aff}.title{font-family:Display,Body,'Segoe UI',sans-serif;font-size:${w*.093}px;line-height:1.06;letter-spacing:-.048em;font-weight:600;margin:0;text-wrap:balance;overflow-wrap:anywhere;max-width:100%;max-height:${feature?h*.47:h*.22}px}.subtitle{font-size:${w*.026}px;line-height:1.5;color:var(--mute);max-width:91%;margin:${w*.027}px 0 0}.phone{position:absolute;width:68%;height:${h*.59}px;left:16%;top:44%;border:2px solid #55525f;border-radius:${w*.073}px;background:#090a0d;padding:${w*.012}px;box-shadow:0 25px 65px #0004;transform:rotate(-5deg);z-index:2}.screen{height:100%;border-radius:${w*.061}px;background:linear-gradient(145deg,#1b1a22,#0e0e14);position:relative;overflow:hidden;display:grid;place-items:center}.island{position:absolute;top:${w*.015}px;left:36%;width:28%;height:${w*.025}px;border-radius:100px;background:#040405}.capture-zone{position:absolute;inset:12% 8% 9%;border:1.5px dashed #74717c66;border-radius:${w*.026}px;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:20px}.capture-zone img{width:20%;height:auto;filter:grayscale(.4);opacity:.22}.capture-zone:after{content:'+';font:300 ${w*.04}px Body;color:#77727e}.orb{position:absolute;width:${w*.9}px;height:${w*.9}px;border-radius:50%;border:1px solid #7c4dff66;right:-36%;bottom:4%;box-shadow:0 0 0 ${w*.09}px #7c4dff0a,0 0 0 ${w*.19}px #7c4dff08}.rule{position:absolute;bottom:6%;inset-inline-start:7.5%;width:8%;height:3px;background:#9d78ff}.folio{position:absolute;bottom:5.5%;inset-inline-end:7.5%;font:${w*.015}px Mono,monospace;color:var(--mute)}[dir=rtl] .phone{transform:rotate(5deg)}[dir=rtl] .title{letter-spacing:0;line-height:1.24;font-family:Body,'Segoe UI',sans-serif}[lang=ja] .title,[lang^=zh] .title,[lang=ko] .title{letter-spacing:-.02em;line-height:1.2}.feature .copy{width:65%;margin-top:${w*.04}px}.feature .title{font-size:${w*.06}px;line-height:1.1}.feature .subtitle{font-size:${w*.019}px}.feature .phone{width:29%;height:120%;left:auto;right:-1%;top:24%;border-radius:45px}.feature[dir=rtl] .phone{left:-1%;right:auto}.feature .screen{border-radius:35px}.feature .orb{width:50%;height:100%;right:-20%;bottom:-20%}.feature .kicker{display:none}.feature .folio,.feature .rule{display:none}
`; }

function pageMarkup(packet, i, feature=false) {
  const p=packet.pages[i];
  return `<section class="shot ${i===1||i===3?'light':''} ${i===4?'purple':''} ${feature?'feature':''}" lang="${packet.locale}" dir="${packet.direction}" data-locale="${packet.locale}" data-page="${i+1}"><header class="brand"><img src="${logo}" alt=""><b>Open Password</b><span class="edition">${feature?'':String(i+1).padStart(2,'0')}</span></header><div class="copy"><div class="kicker">${esc(p.category)}</div><h1 class="title">${esc(p.title)}</h1><p class="subtitle">${esc(p.subtitle)}</p></div><div class="orb"></div><div class="phone"><div class="screen"><div class="island"></div><div class="capture-zone"><img src="${logo}" alt=""></div></div></div><div class="rule"></div><span class="folio">${String(i+1).padStart(2,'0')} / 05</span></section>`;
}
const browser = await chromium.launch({executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try {
  const page=await browser.newPage({deviceScaleFactor:1});
  const formats=[['google-play',1080,1920,false],['app-store',1320,2868,false],['play-feature',1024,500,true]];
  const report=[];
  for(const [platform,w,h,feature] of formats) {
    const markup=packets.flatMap(p=>(feature?[0]:[0,1,2,3,4]).map(i=>pageMarkup(p,i,feature).replace('<section ',`<section data-document-role="page" data-label="${p.locale} ${i+1}" `))).join('');
    const logoCSS=`.logo{display:block;flex-shrink:0;background:url(${logo}) center/contain no-repeat;aspect-ratio:1}.brand .logo{width:${w*.037}px;height:${w*.037}px}.capture-zone .logo{width:20%;opacity:.22;filter:grayscale(.4)}`;
    const compactMarkup=markup.replaceAll(`<img src="${logo}" alt="">`,'<span class="logo" aria-label="Open Password"></span>');
    const html=`<!doctype html><meta charset="utf-8"><title>Open Password ${platform} - 55 locales - Layout drafts</title><style>${css(w,h,feature)}${logoCSS}</style>${compactMarkup}`;
    const htmlPath=path.join(output,`${platform}-55-locales.html`);
    await fs.writeFile(htmlPath,html);
    await page.setViewportSize({width:w,height:h});
    console.log(`Loading ${platform}`);
    await page.goto(pathToFileURL(htmlPath).href, {waitUntil:'domcontentloaded',timeout:60000});
    console.log(`Loaded ${platform}`);
    await page.evaluate(()=>document.fonts.ready);
    // Shrink only when necessary, keeping every language within its reserved headline area.
    const layout=await page.evaluate(()=>Array.from(document.querySelectorAll('.shot')).map(s=>{
      const t=s.querySelector('.title');let size=parseFloat(getComputedStyle(t).fontSize);const max=parseFloat(getComputedStyle(t).maxHeight);
      while((t.scrollHeight>max+2||t.scrollWidth>t.clientWidth+2)&&size>30){size-=2;t.style.fontSize=size+'px'}
      const copy=s.querySelector('.copy').getBoundingClientRect(),phone=s.querySelector('.phone').getBoundingClientRect();
      return {locale:s.dataset.locale,page:Number(s.dataset.page),fontSize:size,titleOverflow:t.scrollHeight>max+2||t.scrollWidth>t.clientWidth+2,copyPhoneOverlap:!s.classList.contains('feature')&&copy.bottom>phone.top+25};
    }));
    report.push({platform,width:w,height:h,pages:layout.length,issues:layout.filter(x=>x.titleOverflow||x.copyPhoneOverlap)});
    // Save fitted text sizes into the portable editable HTML too.
    await fs.writeFile(htmlPath, await page.content());
    if(process.env.PRINT_PDF==='1') await page.pdf({path:path.join(output,`${platform}-55-locales.pdf`),printBackground:true,preferCSSPageSize:true,timeout:60000});
    const shots=page.locator('.shot');
    for(let n=0;n<await shots.count();n++){
      const shot=shots.nth(n), locale=await shot.getAttribute('data-locale'), index=await shot.getAttribute('data-page');
      const dir=path.join(output,platform,locale);await fs.mkdir(dir,{recursive:true});
      await shot.screenshot({path:path.join(dir,`${feature?'feature':'shot-'+index}.png`)});
    }
    console.log(`${platform}: ${layout.length} pages, ${report.at(-1).issues.length} layout issues`);
  }
  await fs.writeFile(path.join(output,'validation.json'),JSON.stringify({localeCount:packets.length,localizedCopyReview:'draft-not-native-reviewed',screenshots:'not-present-placeholder-layouts',formats:report},null,2));
} finally { await browser.close(); }
console.log(`Wrote ${packets.length} locale packets to ${output}`);
