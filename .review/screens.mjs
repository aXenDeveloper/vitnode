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
const submission=page.waitForResponse(r=>r.request().method()==="POST"&&r.url().includes("/content/topics"))
await button(/^Post topic$/).click()
const result=await submission
console.log('RESULT posted',result.status())
if(result.status()!==201){console.log((await result.text()).slice(0,360));throw Error('topic not created')}
await page.waitForURL(/forum\/topics\//)
await wait(1500)
page.on('response',async r=>{if(r.url().includes('community/content'))console.log('RESULT widget',r.status(),(await r.text()).slice(0,320))})
await page.locator('a[href="/forum"]:visible').first().click()
await wait(3200)
console.log("BODY",(await page.locator('body').innerText()).slice(-790))
for(const name of ["Recently viewed","Recent activity"]){
 const part=page.locator('section').filter({has:page.getByRole('heading',{name,exact:true})}).last()
 await part.getByText('Joining as a server helper',{exact:true}).first().waitFor()
 console.log('RESULT',name,'link found')
}
await button(/clear history/i).click()
await page.getByText('Open an article or topic to see it here.').waitFor()
console.log('RESULT cleared')

} catch (error) {
  console.log('Status', (await page.locator('body').innerText()).slice(-1200))
  throw error
} finally {
  await browser.close()
}

// live3c20506dc22ba151d260d20fdd6b9743682b6844