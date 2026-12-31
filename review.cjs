const {chromium}=require('playwright')
const fs=require('node:fs')
;(async()=>{
 const browser=await chromium.launch()
 try {
 for(const width of [1120,390]){
 const p=await browser.newPage({viewport:{width,height:800},reducedMotion:'reduce'})
 p.on('pageerror',err=>console.error(err.message.slice(0,200)))
 await p.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort())
 await p.goto('http://127.0.0.1:5182/')
 await p.locator('[data-shot]').waitFor({timeout:30000})
 await p.evaluate(()=>{document.querySelectorAll('details').forEach(el=>{if(location.host && el.textContent.includes('Emoji packs'))el.open=true});return document.fonts.ready})
 await p.waitForTimeout(500)
 const name='stage-'+process.env.STAGE+'-'+width
 const buf=await p.locator('[data-shot]').screenshot({path:'/tmp/shots/'+name+'.png'})
 console.log('capture',name,buf.length)
 console.log('shot64',name,buf.toString('base64'))
 await p.close()
 }
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exit(1)})