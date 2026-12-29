import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const [id, route, expected, steps] = process.argv.slice(2);
const browser = await chromium.launch();
try {
 for (const width of [1366,390]) {
  const page = await browser.newPage({viewport:{width,height:width===390?844:900},reducedMotion:'reduce',locale:'en-US'});
  page.setDefaultTimeout(15000);
  const go = async route=>{
   const response = await page.goto('http://localhost:3000'+route,{timeout:60000});
   if(!response?.ok()) throw Error('HTTP '+response?.status());
   await page.waitForTimeout(1200);
  };
  await go(route);
  for (const step of JSON.parse(steps)) {
   if(step==='login') {
     await page.locator('input[type=email]').first().fill('test@test.com');
     await page.locator('input[type=password]').first().fill('Test123!');
     await page.locator('form:has(input[type=password]) button[type=submit]').first().click();
   } else if(step.startsWith('/')) await go(step);
   else await page.getByText(new RegExp(step,'i')).first().click();
   await page.waitForTimeout(1200);
  }
  await page.getByText(new RegExp(expected,'i')).first().waitFor({state:'visible'});
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(500);
  const summary = await page.evaluate(()=>({width:document.documentElement.scrollWidth,title:document.title,heading:document.querySelector('h1')?.innerText}));
  if (summary.width>width+1 || /not found|error|unexpected|exception/i.test(summary.title)) throw Error(JSON.stringify(summary));
  const filename=id+'-'+width+'.jpg';
  const data=await page.screenshot({path:filename,type:'jpeg',quality:85,animations:'disabled'});
  console.log('CAPTURE',filename,data.length,summary);
  for(const block of data.toString('base64').match(/.{1,4096}/g)) console.log('PREVIEW-'+width+' '+block);
  await page.close();
 }
} finally { await browser.close() }
