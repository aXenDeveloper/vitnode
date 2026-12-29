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
await go('/forum/create/topic?forum='+process.env.FORUM_ID)
await page.getByPlaceholder(/What.s it about/).first().fill('Joining as a server helper')
const editable=page.locator('[contenteditable="true"]:visible').first()
await editable.click()
await page.keyboard.type('I would like to join the server team.')
await wait(700)
await button(/^Post topic$/).click()
await wait(600)
console.log("Required",(await page.locator('body').innerText()).split("Hours played").at(-1).slice(0,180))
if(!page.url().includes('create/topic')) throw Error('A question was skipped')
await page.getByLabel(/In-game name/).first().fill('MayaPlay')
await page.locator('select').filter({has:page.locator('option[value="Mirage"]')}).first().selectOption({label:'Mirage'})
await page.getByLabel(/Hours played/).first().fill("48")
const submission=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().includes("/content/topics"))
await button(/^Post topic$/).click()
const result=await submission
console.log('RESULT posted',result.status())
if(result.status()!==201){console.log((await result.text()).slice(0,360));throw Error('topic not created')}
await page.waitForURL(/forum\/topics\//)
await wait(1500)
await page.reload()
await page.getByText('MayaPlay',{exact:true}).first().waitFor()
console.log('RESULT answers restored')
for(const width of [1366,390]){
 await page.setViewportSize({width,height:width===390?844:900})
 await page.getByText('MayaPlay',{exact:true}).first().scrollIntoViewIfNeeded()
 await capture(width)
}
} catch (error) {
  console.log('Status', (await page.locator('body').innerText()).slice(-1200))
  throw error
} finally {
  await browser.close()
}

// verify0790ce1b2fdac460b666bcfba4e542c88b8c924c