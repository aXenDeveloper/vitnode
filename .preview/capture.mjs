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
   if(!response?.ok()) throw Error('HTTP '+response?.status()+' '+(await page.locator('body').innerText()).slice(0,320));
   await page.waitForTimeout(4500);
  };
  if (route.startsWith('/admin') || JSON.parse(steps).includes('login')) {
    for(const admin of (route.startsWith('/admin') ? [false,true] : [false])){
      const r=await page.request.post('http://localhost:8000/api/@vitnode/core/users/sign_in',{headers:{origin:'http://localhost:3000'},data:{email:'test@test.com',password:'Test123!',...(admin?{isAdmin:true}:{})}});
      if(!r.ok())throw Error('Sign-in status '+r.status()+' '+(await r.text()).slice(0,100));
    }
  }
  await go(route);
  for (const step of JSON.parse(steps)) {
   if(step==='login') continue;
   if(step.startsWith('role:')){
     const [,role,...name]=step.split(':');
     await page.getByRole(role,{name:new RegExp(name.join(':'),'i')}).first().click();
   } else if(step.startsWith('scroll:')){
     await page.getByText(new RegExp(step.slice(7),'i')).filter({visible:true}).first().evaluate(e=>e.scrollIntoView({block:'center'}));
   } else if(step.startsWith('editForum')){
     const row=page.locator('tr,[data-slot=item],[role=treeitem]').filter({hasText:/Espresso/i}).last();
     if(!await row.isVisible())await page.getByText('Brewing',{exact:true}).first().click();
     await row.getByRole('button',{name:/edit|actions|more/i}).first().click();
     const edit=page.getByRole('menuitem',{name:/edit/i});
     if(await edit.isVisible())await edit.click();
   } else if(step.startsWith('/')) await go(step);
   else await page.getByText(new RegExp(step,'i')).filter({visible:true}).first().click();
   await page.waitForTimeout(1200);
  }
  console.log('VIEW',page.url().split('?')[0],(await page.locator('body').innerText()).slice(0,480));
  await page.getByText(new RegExp(expected,'i')).filter({visible:true}).first().waitFor({state:'visible'});
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(500);
  await page.waitForFunction(()=>!document.querySelector('[data-slot=skeleton]:not([hidden])') || ![...document.querySelectorAll('[data-slot=skeleton]')].some(e=>e.getClientRects().length),null,{timeout:20000});
  await page.waitForTimeout(1200);
  const summary = await page.evaluate(()=>({width:document.documentElement.scrollWidth,title:document.title,heading:document.querySelector('h1')?.innerText}));
  if (summary.width>width+1 || /not found|error|unexpected|exception/i.test(summary.title)) throw Error(JSON.stringify(summary));
  const filename=id+'-'+width+'.jpg';
  const data=await page.screenshot({path:filename,type:'jpeg',quality:85,animations:'disabled'});
  console.log('CAPTURE',filename,data.length,summary);
  for(const block of data.toString('base64').match(/.{1,4096}/g)) console.log('PREVIEW-'+width+' '+block);
  await page.close();
 }
} finally { await browser.close() }
