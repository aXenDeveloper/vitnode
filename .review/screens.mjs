import { chromium } from 'playwright'
const id = Number(process.env.DEMO_PR)
const browser = await chromium.launch()
const context = await browser.newContext({locale:'en-US',reducedMotion:'reduce'})
const page = await context.newPage()
page.setDefaultTimeout(10000)
const admin = id===1069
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

  const capture=async (width)=>{
    await wait(600)
    console.log('SCREEN',width, (await page.locator('body').innerText()).slice(-760))
    const data=await page.screenshot({type:'jpeg',quality:86,animations:'disabled'})
    for(const block of data.toString('base64').match(/.{1,4096}/g)) console.log('IMAGE-'+width+' '+block)
  }
  await page.setViewportSize({width:1366,height:900})
await go("/forum/create/topic?forum="+process.env.FORUM_ID)
const target=page.getByText('Bug report',{exact:true}).first()
await target.waitFor()
await target.click()
await page.getByPlaceholder("2.0.1").fill("2.0.1")
await page.getByRole('switch',{name:/Happens every time/}).click()
await page.getByLabel(/Steps to reproduce/).first().fill("Open the editor and attach a photo.")
for(const width of [1366,390]){
 await page.setViewportSize({width,height:width===390?844:900})
 await target.evaluate(el=>el.closest('fieldset').scrollIntoView({block:"start"}))
 await wait(600)
 await page.evaluate(()=>window.scrollBy(0,-95))
 await capture(width)
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error("Page overflow")
}
await page.getByText("Feature request",{exact:true}).first().click()
await page.getByLabel(/Who would use it/).waitFor()
if(await page.getByLabel(/Steps to reproduce/).count() || await page.getByPlaceholder("2.0.1").inputValue()!=="2.0.1") throw Error("Template switch")
await target.click()
if(await page.getByLabel(/Steps to reproduce/).first().inputValue()!=="") throw Error("Stale answer")
await page.getByLabel(/Steps to reproduce/).first().fill("Test the preview")
await page.getByPlaceholder("2.0.1").focus()
console.log("CHECKED template switching")
} catch (error) {
  console.log('Status', (await page.locator('body').innerText()).slice(-1200))
  throw error
} finally {
  await browser.close()
}

