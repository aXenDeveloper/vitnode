import { chromium } from 'playwright'
const id = Number(process.env.DEMO_PR)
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
  if(id===1077){
    const r=await page.request.post(api+'/support/tickets',{headers,data:{department:'technical',subject:'Download link expired',body:'Could you send me a new download link?'}})
    console.log('Opened ticket',r.status())
  }
  if(id===1068){
    const file=await page.screenshot()
    const r=await page.request.post(api+'/core/admin/files/editor',{headers,multipart:{file:{name:'example.png',mimeType:'image/png',buffer:file}}})
    console.log('Upload',r.status())
  }
  const route=({
    1068:'/admin/core/system/files',1070:'/modcp/warnings?user='+process.env.SOURCE_ID,
    1071:'/admin/core/system/plugins',1072:'/modcp/warnings?user='+process.env.RELATED_ID,
    1073:'/activity',1074:'/admin/core/users/'+process.env.SOURCE_ID,
    1075:'/modcp/warnings?user='+process.env.SPAM_ID,1076:'/calendar',1077:'/support',
  })[id]
  for(const width of [1366,390]) {
    await page.setViewportSize({width,height:width===390?844:900})
    if(id===1069){
      const result=await page.request.post('http://localhost:8090/api/mcp',{headers:{origin:'http://localhost:8090'},data:{jsonrpc:'2.0',id:1,method:'tools/list'}})
      console.log('tools/list',result.status())
      if(!result.ok())throw Error('MCP catalog unavailable')
      const data=await result.json()
      if(!data.result?.tools?.length) throw Error('Missing tools')
      console.log('CATALOG',data.result.tools.map(t=>t.name))
      await page.goto('data:text/plain;charset=utf-8,'+encodeURIComponent(JSON.stringify(data,null,2)))
    }else{
      await go(route)
      if(admin && await page.locator('input[type=password]:visible').count()){
        await page.locator('input[type=email]:visible').first().fill('test@test.com')
        await page.locator('input[type=password]:visible').first().fill('Test123!')
        await button(/^sign in$/i).click()
        await wait(4000)
        if(new URL(page.url()).pathname!==route)await go(route)
      }
      if(id===1077)await page.getByText('Download link expired').first().click()
      if(id===1073)await page.getByText('Custom stream',{exact:true}).first().click()
      if(id===1076 && width===390)await button(/agenda/i).click()
      if(id===1071){
        const item=button(/@vitnode\/blog/i)
        if(await item.getAttribute('aria-expanded')!=='true')await item.click()
        await page.getByText(/Requirements for the installed version/i).first().scrollIntoViewIfNeeded()
      }
      if(id===1074){
        await page.getByRole('tab',{name:/Password & passkeys|Security/i}).first().click()
        await page.getByLabel('ID of the account to keep').fill(process.env.TARGET_ID)
        await button(/Compare accounts/i).click()
        await page.getByText(/Compare another account/i).first().scrollIntoViewIfNeeded()
      }
      if(id===1068)await page.locator('[aria-label^="Metadata ("]').first().click()
      if(id===1070)await button(/check ips/i).click()
      if(id===1072)await button(/related accounts/i).click()
      if(id===1075)await button(/mark as spammer/i).click()
    }
    await wait(2200)
    if(id===1068){
      await page.evaluate(()=>{
        const el=[...document.querySelectorAll('pre,code')].find(x=>x.textContent.includes('uploadScan'))
        let found=false
        for(let child=el; child && child!==document.body;child=child.parentElement){
          if(child.scrollHeight>child.clientHeight && child.clientHeight>0) {
            child.scrollTop=child.scrollHeight
            if (child.scrollTop>0)found=true
          }
        }
        console.log(found)
      })
      await wait(500)
    }
    await page.evaluate(()=>document.fonts.ready)
    console.log('SCREEN',width,(await page.locator('body').innerText()).slice(0,1250))
    const data=await page.screenshot({type:'jpeg',quality:85,animations:'disabled'})
    for(const block of data.toString('base64').match(/.{1,4096}/g)) console.log('IMAGE-'+width+' '+block)
  }
  if(id===1068){
    const {execFileSync}=await import('node:child_process')
    execFileSync('sudo',['systemctl','stop','clamav-daemon.socket','clamav-daemon'])
    const file=await page.screenshot()
    const r=await page.request.post(api+'/core/admin/files/editor',{headers,multipart:{file:{name:'example2.png',mimeType:'image/png',buffer:file}}})
    console.log("Scanner unavailable",r.status())
    if(r.status()!==503)throw Error("Expected 503 for scanner offline")
  }
} catch (error) {
  console.log('Status', (await page.locator('body').innerText()).slice(0,800))
  throw error
} finally {
  await browser.close()
}
