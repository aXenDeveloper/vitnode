import { chromium } from 'playwright'
const id = 1073
const browser = await chromium.launch()
const context = await browser.newContext({locale:'en-US',reducedMotion:'reduce'})
const page = await context.newPage()
page.setDefaultTimeout(10000)
const admin = [1068,1071,1074].includes(id)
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
  page.on('pageerror', e=>console.log("Browser error",e.message))
  page.on("response",r=>{if(r.url().includes('/search/?')||r.url().includes('/search?')) console.log('Search',r.status(),r.url())})
  const inspect=async width=>{
    const report=await page.evaluate(()=>({
      page:document.documentElement.scrollWidth,
      window:innerWidth,
      offenders:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&e.clientWidth>0).slice(0,12).map(e=>[e.tagName,e.className?.toString()?.slice(0,115),e.getBoundingClientRect().right])
    }))
    console.log("MEASURE",width,JSON.stringify(report))
  }
  for (const width of [1366,390,320]) {
    await page.setViewportSize({width,height:width===1366?940:844})
    await go(width===320?'/activity':'/discover')
    await page.locator("article h2").first().waitFor()
    if(await page.getByText('Too many requests',{exact:true}).count()){
      await wait(62000)
      await go('/discover')
    }
    await inspect(width)
    console.log('SCREEN',width,(await page.locator('body').innerText()).slice(0,750))
    {
      const data=await page.screenshot({type:'jpeg',quality:85,animations:'disabled'})
      for(const block of data.toString('base64').match(/.{1,4096}/g)) console.log('IMAGE-'+width+' '+block)
    }
    if(width===1366){
      await page.evaluate(()=>window.scrollTo(0, document.body.scrollHeight))
      await wait(2000)
      console.log("Scrolled",await page.locator("article h2").last().innerText())
      await page.evaluate(()=>window.scrollTo(0,0))
      await wait(600)
    }
    await button(/^filters$/i).click()
    await page.getByLabel("Search words").fill('coffee')
    await inspect(width)
    await button(/Show results/i).click()
    await wait(800)
    console.log('Filters applied',width)
  }
  await button(/^filters$/i).click()
  await page.getByLabel("Stream name").fill("Coffee")
  await button(/^Save stream$/i).click()
  await button(/^Use as default$/i).click()
  await go("/discover")
  await page.getByLabel("Saved on this device").waitFor()
  console.log("Restored",await page.getByLabel("Saved on this device").inputValue())
  await page.setViewportSize({width:390,height:844})
  await go("/pl/odkrywaj")
  await inspect(390)
  console.log("PL", (await page.locator('body').innerText()).slice(0,240))
} catch (error) {
  console.log('Status', (await page.locator('body').innerText()).slice(0,800))
  throw error
} finally {
  await browser.close()
}
