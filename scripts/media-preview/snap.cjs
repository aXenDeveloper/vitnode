const {chromium}=require('playwright');
(async()=>{let b=await chromium.launch({args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']})
let ctx=await b.newContext({viewport:{width:1360,height:985},reducedMotion:"reduce"}),p=await ctx.newPage()
p.setDefaultTimeout(12000)
p.on('pageerror',e=>console.log('error',e.message.slice(0,200),e.stack.slice(0,500)))
p.on('console',m=>console.log(m.text().slice(0,110)))
await p.route("**/*",route=>{const filename=new URL(route.request().url()).pathname.slice(1)||"index.html";return route.fulfill({path:filename}).catch(()=>route.abort())})
let go=async(s="")=>{await p.goto('http://localhost:3994/?'+s,{waitUntil:"domcontentloaded",timeout:12000});await wait(700);await p.locator(s==="before"?'table':'[data-media-item="file-1"]').first().waitFor({state:"visible"});await p.evaluate(()=>document.fonts.ready);await show()}
let wait=ms=>p.waitForTimeout(ms), show=async()=>console.log(p.url(),(await p.locator('body').innerText()).slice(0,220)), snap=async n=>{await wait(200);await p.screenshot({path:process.env.SCREENSHOT_DIR+'/'+n+'.png'})}
if(process.argv[2]==="before"){await go("before");await snap("before");await b.close();return}
await go();await snap("files")
if(await p.locator('[data-media-item="file-1"]').count()){
 await p.locator('[data-media-item="file-1"]').click({button:'right'});await snap("menu");await p.keyboard.press("Escape")
 await p.locator('[data-media-item="file-2"]').focus();await p.keyboard.press("Space");await snap("preview");await p.keyboard.press("Escape");await wait(300)
 await p.locator('[data-media-item="file-2"]').click({button:'right'});await p.getByRole("menuitem",{name:"Edit image"}).click();await wait(350);await snap("editor");await p.keyboard.press("Escape");await wait(300)
 await p.getByRole("button",{name:"List",exact:true}).click();await snap("list")
 await p.getByRole("button",{name:"Grid",exact:true}).click()
 await p.getByRole("button",{name:"New folder"}).click();await snap("new-folder");await p.keyboard.press("Escape")
 await go("pick");await p.locator('[data-media-item="file-1"]').click();await p.locator('[data-media-item="file-2"]').click();await snap("picker")
 await p.getByRole("button",{name:"Use selection"}).click();
 await p.setViewportSize({width:390,height:844});await go("dark");await snap("mobile");
 await p.getByRole('button',{name:"Browse"}).click();await snap("mobile-menu")
 await p.setViewportSize({width:320,height:680});await go("pick");await snap("small-picker")
}
await b.close()})().catch(e=>{console.error(e);process.exit(1)})