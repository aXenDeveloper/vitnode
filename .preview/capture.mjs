import { chromium } from 'playwright';
import fs from 'node:fs/promises';
const [id, route, expected, steps] = process.argv.slice(2);
const browser = await chromium.launch();
try {
 const context=await browser.newContext({reducedMotion:'reduce',locale:'en-US'});
 const page=await context.newPage();
 for (const width of [1366,390]) {
  await page.setViewportSize({width,height:width===390?844:900});
  page.setDefaultTimeout(28000);
  page.on('pageerror',e=>console.log('Page error',e.message.slice(0,200)));
  const go = async route=>{
   const response = await page.goto('http://localhost:3000'+route,{timeout:60000});
   if(!response?.ok()) throw Error('HTTP '+response?.status()+' '+(await page.locator('body').innerText()).slice(0,320));
   await page.waitForTimeout(4500);
  };
  if(width===1366){
  if (route.startsWith('/admin') || JSON.parse(steps).includes('login')) {
    for(const admin of (route.startsWith('/admin') ? [false,true] : [false])){
      const r=await page.request.post('http://localhost:8000/api/@vitnode/core/users/sign_in',{headers:{origin:'http://localhost:3000'},data:{email:'test@test.com',password:'Test123!',...(admin?{isAdmin:true}:{})}});
      if(!r.ok())throw Error('Sign-in status '+r.status()+' '+(await r.text()).slice(0,100));
    }
  }
  await go(route);
  async function signIn(){
    if(!route.startsWith('/admin'))return;
    if(new URL(page.url()).pathname==='/admin')await page.locator('input[type=password]').first().waitFor({state:'visible'});
    if(await page.locator('input[type=password]:visible').count()){
      await page.locator('input[type=email]:visible').first().fill('test@test.com');
      await page.locator('input[type=password]:visible').first().fill('Test123!');
      await page.getByRole('button',{name:/^sign in$/i}).first().click();
      await page.waitForTimeout(5000);
      if(new URL(page.url()).pathname!==route)await go(route);
    }
    await page.waitForTimeout(2200);
  }
  await signIn();
  for (const step of JSON.parse(steps)) {
   if(step==='login') continue;
   console.log('Step',step,page.url(),(await page.locator('body').innerText()).slice(0,550));
   if(step==="openTopic"){
      const a=page.locator('a[href*="/forum/topics/"]').filter({hasText:/Hello from Lisbon|Cold brew ratio/i}).first();
      await a.waitFor({state:'attached'});
      await a.click(); await page.waitForURL(/forum\/topics\//); await page.waitForTimeout(2600);
   } else if(step==="reply"){
      const b=page.getByText(/write a reply|join the discussion|^reply$|be the first to reply/i).filter({visible:true}).first();
      await b.waitFor({state:'visible',timeout:8000}).catch(()=>{});if(await b.count())await b.click(); await page.waitForTimeout(1800);
      await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
   } else if(step==="createForum"){
      const create=page.getByRole('button',{name:/create forum|new forum|add forum|^create$|^add$/i}).first();
      await create.click();
      await page.waitForTimeout(3500);
      await signIn();
      if(await create.isVisible()&&!await page.locator('[role=dialog]:visible,input[name=name]:visible').count())await create.click();
      const f=page.getByRole('menuitem',{name:/forum/i}).first();
      if(await f.isVisible())await f.click();
   } else if(step==="newPoll"){
      const link=page.locator('a[href*="/forum/create/topic"]').first();
      if(await link.count())await go(await link.getAttribute('href'));
      else await page.getByText(/new topic|start a topic/i).filter({visible:true}).first().click();
      await page.getByRole('button',{name:/add poll/i}).first().click();
      await page.waitForTimeout(1400);
      await page.getByText(/add question/i).filter({visible:true}).first().click();
   } else if(step.startsWith('role:')){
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
  } else {
    await page.waitForTimeout(1800);
    for(const step of JSON.parse(steps).filter(v=>v.startsWith('scroll:')))await page.getByText(new RegExp(step.slice(7),'i')).filter({visible:true}).first().evaluate(e=>e.scrollIntoView({block:'center'}));
  }
  console.log('VIEW',page.url().split('?')[0],(await page.locator('body').innerText()).slice(0,480));
  await page.getByText(new RegExp(expected,'i')).filter({visible:true}).first().waitFor({state:'visible'});
  await page.evaluate(()=>document.fonts.ready);
  await page.waitForTimeout(500);
  await page.waitForFunction(()=>!document.querySelector('[data-slot=skeleton]:not([hidden])') || ![...document.querySelectorAll('[data-slot=skeleton]')].some(e=>e.getClientRects().length),null,{timeout:20000});
  await page.waitForTimeout(1200);
  const summary = await page.evaluate(()=>({width:document.documentElement.scrollWidth,title:document.title,heading:document.querySelector('h1')?.innerText}));
  if (summary.width>width+1 || /not found|error|unexpected|exception/i.test(summary.title)) throw Error(JSON.stringify(summary));
  if(route.startsWith('/admin')&&(new URL(page.url()).pathname==='/admin'||await page.locator('input[type=password]:visible').count()))throw Error('Admin session inactive');
  const filename=id+'-'+width+'.jpg';
  const data=await page.screenshot({path:filename,type:'jpeg',quality:85,animations:'disabled'});
  console.log('CAPTURE',filename,data.length,summary);
  for(const block of data.toString('base64').match(/.{1,4096}/g)) console.log('PREVIEW-'+width+' '+block);
  // Keep the AdminCP session active until both captures finish.
 }
} finally { await browser.close() }
