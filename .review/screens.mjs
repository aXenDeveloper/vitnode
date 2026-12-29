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
const {execFileSync}=await import("node:child_process")
const role=Number(process.env.ROLE_ID)
const check=async status=>{
  for(const method of ['tools/list','tools/call']){
    const r=await page.request.post(api.replace('/@vitnode','/mcp'),{headers:{origin:'http://localhost:8000'},data:{jsonrpc:'2.0',id:1,method,params:{name:'vitnode.core.search',arguments:{search:'test'}}}})
    console.log("MCP",method,r.status())
    if(r.status()!==status)throw Error('wrong access')
    if(status===200){const j=await r.json();if(j.error||j.result?.isError)throw Error('unexpected error')}
  }
}
const grant=(grant)=>execFileSync('psql',[process.env.POSTGRES_URL,'-v','ON_ERROR_STOP=1','-c',grant?
  "INSERT INTO core_role_settings (\"roleId\",\"pluginId\",key,value) VALUES ("+role+",'@vitnode/core','mcp.access','true'::jsonb) ON CONFLICT DO NOTHING":
  "DELETE FROM core_role_settings WHERE \"pluginId\"='@vitnode/core' AND key='mcp.access'"])
await check(403);grant(true);await check(200);grant(false);await check(403)
await go('/admin/core/users/roles')
if(await page.locator('input[type=password]:visible').count()){
 await page.locator('input[type=email]:visible').first().fill('test@test.com')
 await page.locator('input[type=password]:visible').first().fill('Test123!')
 await button(/^sign in$/i).click()
 await wait(4000)
 await go('/admin/core/users/roles')
}
const row=page.getByRole('row').filter({has:page.locator('a[href*="roleId='+role+'"]')})
const edit=row.getByRole('button',{name:'Edit role'}).first()
if(await edit.count())await edit.click()
else await page.getByRole('button',{name:'Edit role',exact:true}).first().click()
const d=page.getByRole('dialog').last()
await d.locator('button[data-nav="plugin-0"]').click()
const label=d.getByText('Allow MCP access',{exact:true})
await label.scrollIntoViewIfNeeded()
await label.click()
await capture(1366)
await page.setViewportSize({width:390,height:844})
await wait(600)
await label.scrollIntoViewIfNeeded()
await capture(390)
await page.setViewportSize({width:1366,height:900})
await d.getByRole("button",{name:/save changes/i}).click()
await wait(1800)
await check(200)

} catch (error) {
  console.log('Status', (await page.locator('body').innerText()).slice(-1200))
  throw error
} finally {
  await browser.close()
}

// mc0892025de8657602f174c4c5628d2c220d825b69