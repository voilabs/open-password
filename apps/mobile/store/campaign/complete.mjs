import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'../../../..');
const editorial=process.env.CAMPAIGN_THEME==='editorial';
const out=path.join(here,'output',editorial?'editorial':'complete');
const editorialTheme=editorial?await import('./editorial-style.mjs'):null;
const {chromium}=await import(process.env.PLAYWRIGHT_PACKAGE||'playwright');
const headlines=JSON.parse(await fs.readFile(path.join(here,'headlines.json'),'utf8'));
const localeDir=path.join(root,'apps/mobile/src/i18n/locales');
const locales=(await fs.readdir(localeDir)).filter(f=>f.endsWith('.json')).map(f=>f.slice(0,-5));
const selected=process.env.CAMPAIGN_LOCALES?.split(',')||locales;
const fonts=await Promise.all(['BricolageGrotesque-600.ttf','InstrumentSans-400.ttf','JetBrainsMono-400.ttf'].map(async f=>(await fs.readFile(path.join(root,'apps/extension/store/fonts',f))).toString('base64')));
const logo='data:image/png;base64,'+(await fs.readFile(path.join(root,'apps/web/public/logo.png'))).toString('base64');
const images={};
for(const platform of ['android','ios'])for(const screen of ['list','detail','lock'])images[`${platform}-${screen}`]='data:image/webp;base64,'+(await fs.readFile(path.join(root,'apps/web/public/shots',`${platform}-${screen}.webp`))).toString('base64');
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const packets=[];
for(const locale of locales){
 const t=JSON.parse(await fs.readFile(path.join(localeDir,locale+'.json'),'utf8'));
 const titles=headlines[locale]||(locale.startsWith('en-')?headlines.en:null);
 if(!titles)throw Error('Missing headline '+locale);
 for(const key of ['vaultsTitle','favorites','password','username','copy','masterPassword','unlock','local','storage'])if(!t[key])throw Error(`Missing localized label ${locale}:${key}`);
 const categories=[t.vault,t.username,'2FA',t.masterPassword,t.storage];
 const subtitles=[`${t.vaultsTitle} · ${t.favorites} · ${t.password}`,`${t.username} · ${t.password} · ${t.copy}`,'TOTP · 2FA',`${t.masterPassword} · ${t.unlock}`,`${t.local} · GitHub · GitLab · WebDAV`];
 packets.push({locale,direction:['ar','fa','he'].includes(locale)?'rtl':'ltr',status:'screens-filled-from-website',screenshotLanguage:'en',marketingCopyLanguage:locale,translationReview:'not-native-reviewed',pages:titles.map((title,i)=>({title,subtitle:subtitles[i],category:categories[i],composition:['hero-vault','layered-account-detail','totp-close-up','unlock-portrait','three-screen-finale'][i]}))});
}
await fs.mkdir(out,{recursive:true});
if(editorial)for(const p of packets)p.pages=p.pages.map((item,i)=>({...item,...editorialTheme.content(p,i)}));
await fs.writeFile(path.join(out,'localizations.json'),JSON.stringify(packets,null,2));
const headers=['locale','direction',...Array.from({length:5},(_,i)=>[`title_${i+1}`,`subtitle_${i+1}`,`category_${i+1}`]).flat()];
const cell=v=>'"'+String(v).replaceAll('"','""')+'"';
await fs.writeFile(path.join(out,'canva-bulk-create.csv'),'\uFEFF'+[headers.map(cell).join(','),...packets.map(p=>[p.locale,p.direction,...p.pages.flatMap(s=>[s.title,s.subtitle,s.category])].map(cell).join(','))].join('\r\n'));

function css(w,h,feature){return `
@font-face{font-family:Display;src:url(data:font/ttf;base64,${fonts[0]})} @font-face{font-family:Body;src:url(data:font/ttf;base64,${fonts[1]})} @font-face{font-family:Mono;src:url(data:font/ttf;base64,${fonts[2]})}
@page{size:${w}px ${h}px;margin:0}*{box-sizing:border-box}html,body{margin:0;background:#e8e9ed;font-family:Body,'Segoe UI',sans-serif}.shot{position:relative;width:${w}px;height:${h}px;background:#e8e9ed;color:#18161e;overflow:hidden;break-after:page;--w:${w}px;--h:${h}px}.shot:last-child{break-after:auto}.brand{position:absolute;top:5%;left:7%;right:7%;display:flex;gap:${w*.012}px;align-items:center;font-size:${w*.024}px;letter-spacing:-.035em;z-index:5}.brand img{width:${w*.037}px;height:${w*.037}px;object-fit:contain}.brand b{font-weight:500}.step{margin-inline-start:auto;font:${w*.013}px Mono,monospace;color:#77717e}.copy{position:absolute;top:12.3%;left:7%;right:7%;z-index:6}.kicker{display:flex;align-items:center;gap:10px;color:#665e75;font-size:${w*.014}px;text-transform:uppercase;letter-spacing:.08em;min-height:${w*.025}px}.kicker:before{content:'';height:6px;width:6px;background:#6228e8;border-radius:50%}.title{font:600 ${w*.087}px/1.06 Display,Body,'Segoe UI',sans-serif;letter-spacing:-.048em;margin:${w*.021}px 0 0;text-wrap:balance;overflow-wrap:anywhere;max-height:${h*.19}px}.subtitle{font-size:${w*.022}px;line-height:1.55;max-width:94%;color:#6c6677;margin:${w*.023}px 0 0}.stage{position:absolute;top:36%;bottom:3.5%;left:0;right:0;z-index:3;direction:ltr}.continuity{position:absolute;inset:0 auto auto 0;z-index:1;pointer-events:none}.phone{position:absolute;padding:${w*.008}px;border:1px solid #59535f;border-radius:${w*.052}px;background:#17141e;line-height:0;z-index:3}.phone img{width:100%;height:auto;border-radius:${w*.044}px;display:block}.halo{position:absolute;border:1px solid #b7a5db;border-radius:50%;width:100%;aspect-ratio:1;left:-35%;top:11%;z-index:1}.hero .phone{width:52%;left:24%;top:0;transform:rotate(-4deg)}.hero .halo{width:115%;left:-57%;top:10%}.plate{position:absolute;background:#1b1625;border-radius:${w*.045}px}.account .plate{left:7%;right:7%;top:1%;height:78%;transform:rotate(-5deg);background:#d9d0ed}.account .phone{width:53%;left:47%;top:5%;transform:rotate(8deg)}.crop{position:absolute;overflow:hidden;background:#f2f2f7;border-radius:${w*.03}px;border:1px solid #d4cedd;line-height:0;z-index:4;direction:ltr}.crop img{display:block;width:100%;height:auto;position:absolute;top:0;left:0}.account .crop{width:68%;height:29%;left:3%;top:21%;transform:rotate(-6deg)}.account .crop img{top:-104%}.account .small-label{position:absolute;left:10%;top:64%;font-size:${w*.027}px;line-height:1.5;color:#625b70;z-index:5;max-width:31%}.totp .plate{left:5%;right:5%;top:0;height:92%;background:#6228e8;border-radius:${w*.055}px}.totp .phone{width:38%;left:55%;top:31%;transform:rotate(11deg);z-index:2}.totp .crop{width:85%;height:32%;left:7.5%;top:14%;transform:rotate(-4deg);border:0}.totp .crop img{top:-222%}.totp .technical{position:absolute;left:11%;top:59%;font:${w*.024}px/1.8 Mono,monospace;color:#e9ddff;z-index:5}.unlock .plate{background:#d1c3ed;left:7%;right:7%;top:1%;height:90%;border-radius:48% 48% ${w*.04}px ${w*.04}px}.unlock .phone{width:53%;left:13%;top:1%;transform:rotate(-6deg)}.unlock .badge{position:absolute;left:55%;top:55%;background:#1a1624;color:#fff;padding:${w*.026}px ${w*.023}px;border-radius:${w*.022}px;z-index:5;transform:rotate(5deg);font:${w*.022}px/1.5 Mono,monospace}.finale .plate{left:0;right:0;top:7%;bottom:-7%;border-radius:${w*.065}px ${w*.065}px 0 0;background:#17131f}.finale .phone{width:37%;top:20%}.finale .phone.a{left:-4%;top:25%;transform:rotate(-12deg);z-index:2}.finale .phone.b{left:31%;top:14%;z-index:4}.finale .phone.c{left:67%;top:25%;transform:rotate(12deg);z-index:3}.providers{position:absolute;top:0;left:7%;right:7%;display:flex;gap:8px;justify-content:center;flex-wrap:wrap;z-index:6}.providers span{padding:${w*.012}px ${w*.022}px;border-radius:100px;background:#f9f7ff;border:1px solid #cbc3d9;font:${w*.015}px Mono,monospace}.footer{position:absolute;bottom:1%;left:7%;right:7%;display:flex;justify-content:space-between;font:${w*.01}px Mono,monospace;color:#746a84;z-index:7}.finale .footer{color:#b4a3cf}[dir=rtl] .copy{direction:rtl}[dir=rtl] .title{letter-spacing:0;line-height:1.24;font-family:Body,'Segoe UI',sans-serif}[lang=ja] .title,[lang^=zh] .title,[lang=ko] .title{letter-spacing:-.02em;line-height:1.2}.feature .brand{top:12%;font-size:${w*.021}px}.feature .copy{top:31%;right:40%}.feature .title{font-size:${w*.055}px;max-height:${h*.43}px}.feature .kicker,.feature .step,.feature .footer{display:none}.feature .subtitle{font-size:${w*.018}px}.feature .stage{top:22%;bottom:-45%;left:57%;right:-4%}.feature .phone{width:77%;left:10%;top:0;transform:rotate(9deg)}.feature .halo{width:160%;left:-15%;top:5%}.feature .continuity{display:none}
`;}
function markup(p,i,platform,w,h,feature=false){
 const data=p.pages[i],source=platform==='app-store'?'ios':'android';
 const img=screen=>`<img class="native-shot" data-source="${source}-${screen}" src="${images[source+'-'+screen]}" alt="${source} ${screen} (English original)">`;
 const phone=(screen,extra='')=>`<div class="phone ${extra}">${img(screen)}</div>`;
 let stage;
 if(feature||i===0)stage='<div class="halo"></div>'+phone('list');
 else if(i===1)stage='<div class="plate"></div>'+phone('detail')+`<div class="crop">${img('detail')}</div><div class="small-label">${esc(data.subtitle)}</div>`;
 else if(i===2)stage='<div class="plate"></div>'+phone('detail')+`<div class="crop">${img('detail')}</div><div class="technical">TOTP<br>2FA</div>`;
 else if(i===3)stage='<div class="plate"></div>'+phone('lock')+'<div class="badge">AES-256<br>GCM</div>';
 else stage='<div class="plate"></div><div class="providers"><span>GitHub</span><span>GitLab</span><span>WebDAV</span></div>'+phone('lock','a')+phone('list','b')+phone('detail','c');
 const wave=`<svg class="continuity" width="${w*5}" height="${h}" viewBox="0 0 ${w*5} ${h}" style="left:${-i*w}px" xmlns="http://www.w3.org/2000/svg"><path d="M 0 ${h*.52} C ${w*.4} ${h*.30},${w*.6} ${h*.76},${w} ${h*.52} S ${w*1.6} ${h*.30},${w*2} ${h*.52} S ${w*2.6} ${h*.76},${w*3} ${h*.52} S ${w*3.6} ${h*.30},${w*4} ${h*.52} S ${w*4.6} ${h*.76},${w*5} ${h*.52}" fill="none" stroke="#b59cdd" stroke-width="${w*.009}" opacity=".5"/></svg>`;
 return `<section class="shot ${['hero','account','totp','unlock','finale'][i]} ${feature?'feature':''}" lang="${p.locale}" dir="${p.direction}" data-document-role="page" data-label="${p.locale} ${i+1}" data-locale="${p.locale}" data-page="${i+1}">${wave}<header class="brand"><img src="${logo}" alt="Open Password"><b>Open Password</b><span class="step">${String(i+1).padStart(2,'0')} / 05</span></header><div class="copy"><div class="kicker">${esc(data.category)}</div><h1 class="title">${esc(data.title)}</h1><p class="subtitle">${esc(data.subtitle)}</p></div><div class="stage">${stage}</div><div class="footer"><span>OPEN PASSWORD</span><span>0${i+1} — 05</span></div></section>`;
}
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const reports=[];
try{
 const page=await browser.newPage({deviceScaleFactor:1});
 const formats=[['google-play',1080,1920,false],['app-store',1320,2868,false],['play-feature',1024,500,true]].filter(x=>!process.env.CAMPAIGN_FORMATS||process.env.CAMPAIGN_FORMATS.split(',').includes(x[0]));
 for(const [platform,w,h,feature]of formats){
  const report={platform,width:w,height:h,pages:0,issues:[]};
  await page.setViewportSize({width:w,height:h});
  for(const p of packets.filter(p=>selected.includes(p.locale))){
   const indices=feature?[0]:[0,1,2,3,4];
   const cropCSS=editorial?'':'.account .crop{height:auto;aspect-ratio:899/410}.account .crop img{top:0;transform:translateY(-17%)}.totp .crop{height:auto;aspect-ratio:899/340}.totp .crop img{top:0;transform:translateY(-43%)}';
   const themeData={w,h,feature,fonts,logo,images,esc};
   const style=editorial?editorialTheme.css(themeData):css(w,h,feature);
   const html=`<!doctype html><html><head><meta charset="utf-8"><style>${style}${cropCSS}</style></head><body>${indices.map(i=>editorial?editorialTheme.markup(p,i,platform,themeData):markup(p,i,platform,w,h,feature)).join('')}</body></html>`;
   await page.setContent(html,{waitUntil:'load'});
   await page.evaluate(()=>document.fonts.ready);
   const measured=await page.evaluate(()=>Array.from(document.querySelectorAll('.shot')).map(s=>{
    const t=s.querySelector('.title');let size=parseFloat(getComputedStyle(t).fontSize);const max=parseFloat(getComputedStyle(t).maxHeight);
    while((t.scrollHeight>max+2||t.scrollWidth>t.clientWidth+2)&&size>30){size-=2;t.style.fontSize=size+'px'}
    if(!s.classList.contains('feature')){
     const copy=s.querySelector('.copy'),stage=s.querySelector('.stage');
     while(copy.getBoundingClientRect().bottom>stage.getBoundingClientRect().top-16&&size>36){size-=2;t.style.fontSize=size+'px'}
     const sub=s.querySelector('.subtitle');let subSize=parseFloat(getComputedStyle(sub).fontSize);
     while(copy.getBoundingClientRect().bottom>stage.getBoundingClientRect().top-16&&subSize>16){subSize-=1;sub.style.fontSize=subSize+'px'}
    }
    const copy=s.querySelector('.copy').getBoundingClientRect(),stage=s.querySelector('.stage').getBoundingClientRect();
    const native=[...s.querySelectorAll('.native-shot')];
    return{locale:s.dataset.locale,page:Number(s.dataset.page),composition:s.className,overflow:t.scrollHeight>max+2||t.scrollWidth>t.clientWidth+2,overlap:!s.classList.contains('feature')&&copy.bottom>stage.top-10,filledScreens:native.length,broken:native.filter(i=>!i.complete||!i.naturalWidth).length,sourcePlatforms:[...new Set(native.map(i=>i.dataset.source.split('-')[0]))]};
   }));
   report.pages+=measured.length;
   report.issues.push(...measured.filter(x=>x.overflow||x.overlap||x.broken||!x.filledScreens||x.sourcePlatforms.some(x=>x!==(platform==='app-store'?'ios':'android'))));
   const pngDir=path.join(out,platform,p.locale),pdfDir=path.join(out,'pdf-parts',platform),htmlDir=path.join(out,'html',platform);
   await Promise.all([pngDir,pdfDir,htmlDir].map(d=>fs.mkdir(d,{recursive:true})));
   await fs.writeFile(path.join(htmlDir,p.locale+'.html'),await page.content());
   // Capture one visible page at a time: scrolling transformed native images can
   // produce incomplete compositing in long Chromium documents.
   for(let n=0;n<indices.length;n++){
    await page.evaluate(async index=>{
     document.querySelectorAll('.shot').forEach((s,i)=>{s.style.display=i===index?'block':'none'});
     window.scrollTo(0,0);
     await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    },n);
    await page.screenshot({path:path.join(pngDir,feature?'feature.png':`shot-${n+1}.png`)});
   }
   await page.evaluate(()=>document.querySelectorAll('.shot').forEach(s=>s.style.removeProperty('display')));
   await page.pdf({path:path.join(pdfDir,p.locale+'.pdf'),printBackground:true,preferCSSPageSize:true,timeout:30000});
   console.log(`${platform} ${p.locale}: ${indices.length} filled designs, ${measured.filter(x=>x.overflow||x.overlap||x.broken).length} issues`);
  }
  reports.push(report);
 }
}finally{await browser.close()}
const snapshot={localeCount:selected.length,screenSources:'apps/web/public/shots/{android,ios}-{list,detail,lock}.webp',screenLanguage:'en',marketingCopy:'localized',nativeRecapture:false,formats:reports};
if(selected.length!==locales.length){
 try{
  const previous=JSON.parse(await fs.readFile(path.join(out,'validation.json'),'utf8'));
  if(previous.localeCount===locales.length){
   for(const report of reports){const old=previous.formats.find(x=>x.platform===report.platform);if(old)old.issues=[...old.issues.filter(x=>!selected.includes(x.locale)),...report.issues]}
   snapshot.localeCount=previous.localeCount;snapshot.formats=previous.formats;
  }
 }catch{}
}
await fs.writeFile(path.join(out,'validation.json'),JSON.stringify(snapshot,null,2));
