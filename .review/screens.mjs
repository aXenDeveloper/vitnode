import { chromium } from 'playwright'
const id = Number(process.env.DEMO_PR)
const browser = await chromium.launch()
const context = await browser.newContext({locale:'en-US',reducedMotion:'reduce'})
const page = await context.newPage()
page.setDefaultTimeout(10000)
const admin = false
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
await go("/admin/forum/forums")
if(await button(/^Sign in$/).isVisible()){
 await page.locator("input[type=email]").first().fill("test@test.com")
 await page.locator("input[type=password]").first().fill("Test123!")
 await button(/^Sign in$/).click()
 await wait(4500)
 console.log("Admin landing",page.url(),(await page.locator('body').innerText()).slice(-400))
 if(!await button(/Edit.*Product feedback/).isVisible()){
  const link=page.getByRole("link",{name:/^Forums$/}).first()
  if(await link.isVisible())await link.click()
  else await go("/admin/forum/forums")
  await wait(1200)
 }
}
console.log("ADMIN", (await page.locator("body").innerText()).slice(-900))
console.log("ADMINBUTTONS", await page.locator('button').evaluateAll(nodes=>nodes.map(el=>el.getAttribute("aria-label")||el.innerText).slice(-25)))
if(await page.getByRole("button",{name:/Edit.*Product feedback/}).count()){
 await button(/Edit.*Product feedback/).click()
} else {
 await page.getByText("Product feedback",{exact:true}).first().click()
}
await page.getByText("Custom topic fields",{exact:true}).first().waitFor()
const adminTarget=page.getByText("Fields for all topics",{exact:true}).first()
for(const width of [1366,390]){
 await page.setViewportSize({width,height:width===390?844:900})
 await adminTarget.evaluate(el=>el.scrollIntoView({block:"start"}))
 await wait(400)
 await capture("admin"+width)
}
await button(/^Add template$/).click()
await page.getByLabel("Template name",{exact:true}).last().fill("Help wanted")
console.log("CHECKED admin template")
await button(/^Save changes$/).click()
await page.getByText("Custom topic fields",{exact:true}).first().waitFor({state:'hidden'})
await go("/forum/create/topic?forum="+process.env.FORUM_ID)
await page.getByText("Help wanted",{exact:true}).first().waitFor()
console.log("CHECKED saved template")
} catch (error) {
  console.log('Status', (await page.locator('body').innerText()).slice(-1200))
  throw error
} finally {
  await browser.close()
}

