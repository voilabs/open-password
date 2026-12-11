import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=path.join(path.dirname(fileURLToPath(import.meta.url)),'output','complete');
const {chromium}=await import(process.env.PLAYWRIGHT_PACKAGE||'playwright');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
 const page=await browser.newPage({deviceScaleFactor:1});
 for(const [platform,w,h]of [['google-play',1080,1920],['app-store',1320,2868],['play-feature',1024,500]]){
  await page.setViewportSize({width:w,height:h});
  for(const file of await fs.readdir(path.join(dir,'html',platform))){
   const locale=file.slice(0,-5);
   if(process.env.CAMPAIGN_LOCALES&&!process.env.CAMPAIGN_LOCALES.split(',').includes(locale))continue;
   await page.setContent(await fs.readFile(path.join(dir,'html',platform,file),'utf8'),{waitUntil:'load'});
   await page.evaluate(()=>document.fonts.ready);
   const count=await page.locator('.shot').count();
   for(let n=0;n<count;n++){
    await page.evaluate(async index=>{
     document.querySelectorAll('.shot').forEach((s,i)=>{s.style.display=i===index?'block':'none'});
     window.scrollTo(0,0);
     await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
     await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    },n);
    await page.screenshot({path:path.join(dir,platform,locale,platform==='play-feature'?'feature.png':`shot-${n+1}.png`)});
   }
   console.log(`${platform} ${locale}: ${count} isolated PNG captures`);
  }
 }
}finally{await browser.close()}
