import { chromium } from 'playwright'
const id = Number(process.env.DEMO_PR)
const browser = await chromium.launch()
const context = await browser.newContext({locale:'en-US',reducedMotion:'reduce'})
const page = await context.newPage()
page.setDefaultTimeout(10000)
const admin = true
const api = 'http://localhost:8000/api/@vitnode'
const headers = {origin:'http://localhost:3000'}
const wait = ms => page.waitForTimeout(ms)
const button = name => page.getByRole('button',{name}).first()
const go = async route=>{
  const r = await page.goto('http://localhost:3000'+route,{timeout:45000})
  console.log('HTTP',r.status(),route)
  await wait(3500)
}
try {
  for(const isAdmin of admin ? [false,true] : [false]) {
    const r=await page.request.post(api+'/core/users/sign_in',{headers,data:{email:'test@test.com',password:'Test123!',isAdmin}})
    if(!r.ok()) throw Error('Sign-in '+r.status())
  }

  const capture=async (label)=>{
    await wait(1000)
    console.log("BASELINE", label, (await page.locator("body").innerText()).slice(-400))
    const data=await page.screenshot({type:'jpeg',quality:85,animations:'disabled'})
    for(const block of data.toString('base64').match(/.{1,4096}/g)) console.log('BEFORE-'+label+' '+block)
  }
  await page.setViewportSize({width:1366,height:900})
  const file=await page.screenshot()
  await page.request.post(api+'/core/admin/files/editor',{headers,multipart:{file:{name:'example.png',mimeType:'image/png',buffer:file}}})
  for(const n of [1071,1068,1074,1070,1075]){
    try{
      const route=({1071:'/admin/core/system/plugins',1068:'/admin/core/system/files',1074:'/admin/core/users/2',1070:'/modcp/warnings?user=2',1075:'/modcp/warnings?user=2'})[n]
      await go(route)
      if(await page.locator('input[type=password]:visible').count()){
        await page.locator('input[type=email]:visible').first().fill('test@test.com')
        await page.locator('input[type=password]:visible').first().fill('Test123!')
        await button(/^sign in$/i).click()
        await wait(4000)
        if(new URL(page.url()).pathname!==route)await go(route)
      }
      if(n===1071){
        const item=button(/@vitnode\/blog/i)
        if(await item.getAttribute('aria-expanded')!=='true')await item.click()
        await item.scrollIntoViewIfNeeded()
      }
      if(n===1074)await page.getByRole('tab',{name:/Password & passkeys|Security/i}).first().click()
      if(n===1068)await page.locator('[aria-label^="Metadata ("]').first().click()
      if(n===1075)await button(/mark as spammer/i).click()
      await capture(n)
    } catch (e) {console.log("Skipped",n,e.message.slice(0,200))}
  }
} finally { await browser.close() }
