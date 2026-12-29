import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const [id, route, expected, steps] = process.argv.slice(2);
const browser = await chromium.launch();
try {
 const context=await browser.newContext({reducedMotion:'reduce',locale:'en-US'});
 for (const width of [1366,390]) {
  const page=await context.newPage();
  await page.setViewportSize({width,height:width===390?844:900});
  page.setDefaultTimeout(28000);
  page.on('pageerror',e=>console.log('Page error',e.message.slice(0,200)));
  const output=await fs.readFile(new URL('./output.txt',import.meta.url),'utf8');
  if(!output.trim())throw Error('Missing output');
  await page.setContent('<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:24px;color:#e5e7ee;background:#141519;font:16px/1.5 monospace}b{color:#92c8ff}pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}@media(max-width:500px){body{padding:14px;font-size:13px}}</style><b></b><pre></pre>');
  await page.locator('b').evaluate((e,t)=>e.textContent='$ vitnode '+t,route);
  await page.locator('pre').evaluate((e,t)=>e.textContent=t,output.replace(/\x1b\[[0-9;]*m/g,'').trimEnd());
  const summary={command:route,lines:output.split('\n').length};
  const filename=id+'-'+width+'.jpg';
  const data=await page.screenshot({path:filename,type:'jpeg',quality:90,fullPage:true,animations:'disabled'});
  console.log('CAPTURE',filename,data.length,summary);
  for(const block of data.toString('base64').match(/.{1,4096}/g)) console.log('PREVIEW-'+width+' '+block);
  // Keep the AdminCP session active until both captures finish.
 }
} finally { await browser.close() }
