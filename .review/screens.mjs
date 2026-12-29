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
      const session=(await context.cookies('http://localhost:8090')).map(c=>c.name+'='+c.value).join('; ')
      const {spawnSync}=await import('node:child_process')
      const input=[{id:1,method:"initialize",params:{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"demo",version:"0.1.0"}}},{id:2,method:"tools/list"},{id:3,method:"tools/call",params:{name:"vitnode.core.search",arguments:{search:"forum"}}}].map(m=>JSON.stringify({...m,jsonrpc:'2.0'})).join('\n')+'\n'
      const child=spawnSync('node',['packages/mcp/stdio.mjs'],{input,encoding:'utf8',env:{...process.env,VITNODE_MCP_URL:'http://localhost:8090/api/mcp',VITNODE_MCP_COOKIE:session}})
      if(child.status!==0) throw Error('Bridge failed')
      const results=child.stdout.trim().split('\n').map(l=>JSON.parse(l))
      console.log('Bridge checks',results.map(r=>[r.id,!!r.result,!!r.result?.isError]))
      if(results.length!==3||!results[0].result?.serverInfo||!results[1].result?.tools?.length||!results[2].result?.content?.length||results[2].result.isError)throw Error('Bridge result missing')
      for(const method of ['tools/list','tools/call']){
        const r=await page.request.post('http://localhost:8091/api/mcp',{headers:{origin:'http://localhost:8091'},data:{jsonrpc:'2.0',id:4,method,params:{name:'vitnode.core.search',arguments:{search:'forum'}}}})
        console.log('Unlisted role',method,r.status())
        if(r.status()!==403)throw Error('Role was not denied')
      }
      break
    }
  }
} finally { await browser.close() }
