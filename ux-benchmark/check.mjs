import {createServer} from "node:http"
import {build} from "esbuild"
import {readFileSync as read, writeFileSync as write, mkdirSync} from "node:fs"
import {execFileSync as exec} from "node:child_process"
import {chromium} from "playwright"
import sharp from "sharp"
import assert from "node:assert/strict"
import {draft,reports,sample} from "./data.js"
const browser=await chromium.launch()
const results=[]
mkdirSync("shots",{recursive:true})
const variants=["A","B","C","D"]
for(const version of variants){
 const core=version==="B"||version==="C"
 const css=read("app.css","utf8").replace('@source "./*.jsx";', (core?'@import "./core/shadcn.css";\n@import "./core/theme.css";\n@source "./core/components/ui";\n':'')+'@source "./*.jsx";')
 write("entry.css",css)
 exec("npx",["tailwindcss","-i","entry.css","-o","out.css"])
 const out=await build({entryPoints:["mount.jsx"],bundle:true,jsx:"automatic",alias:{"@vitnode/core":"./core",kit:core?"./vitnode.jsx":"./native.jsx",layout:(version==="C"||version==="D")?"./focused.jsx":"./standard.jsx"},write:false,minify:true,define:{"process.env.NODE_ENV":'"production"'}})
 const ctx=await browser.newContext({locale:"pl-PL"})
 const server=createServer((req,res)=>{
 const route={fulfill:({contentType,body})=>{res.setHeader("Content-Type",contentType);res.end(body)}}
 const file=req.url.split("/").pop()
 if(file==="app.js") return route.fulfill({contentType:"application/javascript",body:out.outputFiles[0].contents})
 if(file==="out.css")return route.fulfill({contentType:"text/css",body:read("out.css")})
 if(file==="inter.woff2")return route.fulfill({contentType:"font/woff2",body:read("node_modules/@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2")})
 if(file==="latin.woff2")return route.fulfill({contentType:"font/woff2",body:read("node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2")})
 return route.fulfill({contentType:"text/html",body:'<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Przystań</title><link rel="stylesheet" href="/out.css"><style>@font-face{font-family:"Inter Variable";src:url(/latin.woff2);font-weight:100 900}@font-face{font-family:"Inter Variable";src:url(/inter.woff2);font-weight:100 900;unicode-range:U+0100-024F}</style></head><body><div id="root"></div><script src="/app.js"></script></body></html>'})})
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve))
 for(const [width,height] of [[1200,820],[390,844],[320,680]]){
 for(const view of ["forum","article","queue"]){
 for(const secondary of [false,true]){
 console.log("CASE",version,width,view,secondary)
 const page=await ctx.newPage()
 page.setDefaultTimeout(2500)
 page.on("pageerror",err=>console.log("BROWSER ERROR",err.message))
 await page.setViewportSize({width,height})
 await page.goto("http://127.0.0.1:"+server.address().port+"/#"+view,{timeout:15000})
 try {
 const main=page.locator("main")
 await main.waitFor()
 await page.evaluate(()=>document.fonts.ready)
 await page.waitForTimeout(100)
 const initial=await page.evaluate(()=>({pageHeight:document.documentElement.scrollHeight,overflow:document.documentElement.scrollWidth>innerWidth,visible:[...document.querySelectorAll('button,input:not([type=hidden]),textarea,select,[role=switch]')].filter(el=>el.getBoundingClientRect().height>8&&el.getBoundingClientRect().bottom<=innerHeight).length}))
 if(!secondary&&width!==320)await page.screenshot({path:"shots/"+view+"-"+width+"-"+version+".png"})
 let actions=0,entries=0,travel=0,overflow=initial.overflow
 const run=async (locator,fn)=>{
 const y=await page.evaluate(()=>scrollY)
 await fn(locator)
 await page.waitForTimeout(70)
 const state=await page.evaluate(()=>[scrollY,document.documentElement.scrollWidth>innerWidth])
 travel+=Math.abs(state[0]-y)
 overflow ||=state[1]
 }
 const button=name=>page.getByRole("button",{name,exact:true})
 const click=async name=>{actions++;await run(button(name),el=>el.click())}
 const pick=async (label,value)=>{entries++;await run(page.getByLabel(label,{exact:true}),el=>el.selectOption(value))}
 const fill=async (label,value)=>{entries++;await run(page.getByLabel(label,{exact:true}),el=>el.fill(value))}
 const saved=async key=>page.evaluate(k=>sessionStorage.getItem(k),key)
 if(view==="forum"){
 if(secondary){await fill("Adres URL","pomoc")}
 else {actions++;await run(page.getByRole("switch",{name:"Zamykaj nieaktywne tematy"}),el=>el.click());await pick("Dni od ostatniej odpowiedzi","90")}
 await click("Zapisz zmiany")
 assert.deepEqual(JSON.parse(await saved("forum")),secondary?{...sample,slug:"pomoc",days:null}:{...sample,close:true,days:90})
 } else if(view==="article"){
 if(secondary){
 if(!await page.getByLabel("Kategoria",{exact:true}).isVisible())await click("Ustawienia")
 await pick("Kategoria","Poradniki")
 }else await fill("Treść",draft.body+" Tak zapamiętam ten rejs.")
 await click("Zapisz szkic")
 assert.deepEqual(JSON.parse(await saved("article")),secondary?{...draft,category:"Poradniki"}:{...draft,body:draft.body+" Tak zapamiętam ten rejs."})
 }else{
 const item=reports[Number(secondary)]
 if(!await page.getByText(item[4],{exact:true}).isVisible()){
 if(await button("Otwórz "+item[0]).isVisible())await click("Otwórz "+item[0])
 else{
 const row=page.locator(".ticket").filter({hasText:item[0]})
 if(!await row.isVisible())await click("← Wszystkie zgłoszenia")
 actions++;await run(row,el=>el.click())
 }}
 await page.getByText(item[6],{exact:true}).waitFor()
 await click("Ukryj odpowiedź")
 assert.equal(await saved(item[0]),"hidden")
 assert.equal(await saved(reports[Number(!secondary)][0]),null)
 }
 await page.getByRole("status").waitFor()
 const row={view,width,version,secondary,...initial,overflow,actions,entries,travel}
 console.log("MEASURE",JSON.stringify(row));results.push(row)
 } catch(error) {console.log('FAILED_CASE',version,width,view,secondary,error.message.slice(0,480), (await page.locator('main').innerText()).slice(0,220));process.exitCode=1}
 await page.close()
 }}}
 await ctx.close()
 server.close()
}
await browser.close()
console.log("RESULT:"+Buffer.from(JSON.stringify(results,null,2)).toString("base64"))
for(const view of ["forum","queue","article"]){
 for(const width of [1200,390]){
 const h=width===1200?820:844
 const files=variants.map(v=>"shots/"+view+"-"+width+"-"+v+".png")
 for(const [key,which] of [["pair",[0,2]],["all",[0,1,2]],["control",[3,2]]]){
 const stride=width+16
 const jpg=await sharp({create:{width:stride*which.length-16,height:h,channels:3,background:"#d3d7dd"}}).composite(which.map((n,i)=>({input:files[n],left:stride*i,top:0}))).jpeg({quality:89,mozjpeg:true}).toBuffer()
 for(const chunk of jpg.toString("base64").match(/.{1,6000}/g))console.log("SHOT:"+view+"-"+width+"-"+key+":"+chunk)
 }}}
