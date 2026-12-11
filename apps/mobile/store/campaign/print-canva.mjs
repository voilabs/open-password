import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=path.join(path.dirname(fileURLToPath(import.meta.url)),'output');
const {chromium}=await import(process.env.PLAYWRIGHT_PACKAGE||'playwright');
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
try{
  const page=await browser.newPage();
  const formats=process.env.CAMPAIGN_FORMATS?.split(',')||['google-play','app-store','play-feature'];
  for(const format of formats){
    const html=await fs.readFile(path.join(dir,`${format}-55-locales.html`),'utf8');
    const locales=process.env.CAMPAIGN_LOCALES?.split(',')||JSON.parse(await fs.readFile(path.join(dir,'localizations.json'),'utf8')).map(p=>p.locale);
    const style=html.match(/<style>([\s\S]*?)<\/style>/)[1];
    const sections=html.match(/<section\b[\s\S]*?<\/section>/g);
    for(const locale of locales){
      const selected=sections.filter(s=>s.includes(`data-locale="${locale}"`));
      await page.setContent(`<!doctype html><meta charset="utf-8"><style>${style}</style>${selected.join('')}`,{waitUntil:'load'});
      await page.evaluate(()=>document.fonts.ready);
      await fs.mkdir(path.join(dir,'pdf-parts',format),{recursive:true});
      await page.pdf({path:path.join(dir,'pdf-parts',format,`${locale}.pdf`),printBackground:true,preferCSSPageSize:true,timeout:30000});
      console.log(`PDF ${format} ${locale}: ${selected.length} pages`);
    }
  }
}finally{await browser.close()}
