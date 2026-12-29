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
page.on('pageerror',e=>console.log("Browser error",e.message.slice(0,200)))
page.on('response',r=>{if(r.url().includes('community/'))console.log('Widgets',r.status(),r.url())})
await go("/forum")
for(const width of [1366,390]){
 await page.setViewportSize({width,height:width===390?844:900})
 if(width===390&&await page.getByRole("tab",{name:"Forums"}).count())await page.getByRole('tab',{name:"Forums"}).click()
 await wait(1800)
 const target=page.getByText("Who's online",{exact:true}).first()
 if(await target.count())await target.scrollIntoViewIfNeeded()
 console.log("BODY",(await page.locator("body").innerText()).slice(0,600)); await capture(width)
}
await page.getByText("Community statistics",{exact:true}).first().waitFor({state:"attached"})
} catch (error) {
  console.log('Status', (await page.locator('body').innerText()).slice(-1200))
  throw error
} finally {
  await browser.close()
}

// co8a2e592cc55544f0dd552718abfa36d51715f857