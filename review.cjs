const {chromium}=require('playwright')
const fs=require('node:fs')
;(async()=>{
 const browser=await chromium.launch()
 try {
 for(const width of [1120,390]){
 const p=await browser.newPage({viewport:{width,height:800},reducedMotion:'reduce'})
 let missing=''
 p.on('pageerror',err=>{console.error(err.stack?.slice(0,700)||err.message.slice(0,250));missing=/start-fixture.js.*named '([A-Za-z0-9_]+)'/.exec(err.message)?.[1]})
 p.on('requestfailed',r=>console.log('unavailable',r.url().slice(0,100)))
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,160))})
 await p.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
 await p.goto('http://127.0.0.1:5182/')
 for(let attempt=0;attempt<7;attempt++) {
 try {await p.locator('[data-shot]').waitFor({timeout:5000});break}
 catch(err){
 if(!missing)throw err
 const path='packages/vitnode/start-fixture.js';
 fs.appendFileSync(path,'\nexport const '+missing+'=()=>null;\n')
 missing=''
 await p.reload()
 }
}
 await p.evaluate(()=>{document.querySelectorAll('details').forEach(el=>{if(location.host && /Emoji packs|Editor toolbar/.test(el.textContent))el.open=true});return document.fonts.ready})
 await p.waitForTimeout(500)
 const name='stage-'+process.env.STAGE+'-'+width
 const buf=await p.locator('[data-shot]').screenshot({path:'/tmp/shots/'+name+'.png'})
 console.log('capture',name,buf.length)
 for (const part of buf.toString('base64').match(/.{1,3000}/g)) console.log('shot64',name,part)
 await p.close()
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)})