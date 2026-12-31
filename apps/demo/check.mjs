import { createServer } from "vite";
import tailwind from "@tailwindcss/vite";
import { resolve } from "node:path";
import { chromium } from 'playwright';
const server = await createServer({
 configFile:false,plugins:[tailwind()],resolve:{alias:{"@":resolve("../../plugins/forum/src")},dedupe:["react","react-dom","use-intl"]},server:{host:'127.0.0.1',port:4789,strictPort:true,fs:{allow:[resolve("../..")]}}
});
await server.listen();
const browser=await chromium.launch({executablePath:process.env.CHROME});
try{
 for(const width of [1366,390]){
 const page=await browser.newPage({viewport:{width,height:980},reducedMotion:"reduce"});
 page.on("pageerror",error=>console.log("PREVIEW ERROR",error.message));
 page.on("console",msg=>{if(msg.type()==="error") console.log("BROWSER ERROR",msg.text().slice(0,350))});
 await page.goto("http://127.0.0.1:4789/check.html");
 await page.getByText("Saturday",{exact:true}).first().waitFor();
 await page.getByText("Ethiopian natural",{exact:true}).first().click();
 await page.getByText("Saturday",{exact:true}).first().click();
 await page.evaluate(()=>document.fonts.ready);
 await page.waitForTimeout(600);
 for(const step of ["ballot","results","settings"]){
  if(step==="results"){await page.getByRole("button",{name:/Test vote/i}).click();await page.waitForTimeout(1200)}
  if(step==="settings"){
  await page.goto("http://127.0.0.1:4789/check.html?edit");
  await page.getByRole("button",{name:/Voting settings/i}).click();
  await page.waitForTimeout(900)
  }
  await page.evaluate(()=>document.fonts.ready);
  console.log("MEASURE",step,width,await page.evaluate(()=>[innerWidth,document.body.scrollWidth,[...document.querySelectorAll("body *")].filter(el=>el.getBoundingClientRect().right>innerWidth+2).slice(0,10).map(el=>el.tagName+" "+el.className.toString().slice(0,100))]));
  const bytes=await page.screenshot({fullPage:true,type:"jpeg",quality:85,animations:"disabled",path:"captures/"+step+"-"+width+".jpg"});
  const data=bytes.toString("base64");
  for(let i=0;i<data.length;i+=3200)console.log("JPEG",step,width,data.slice(i,i+3200));
 }
 await page.close();
 }
}finally{await browser.close();await server.close()}
