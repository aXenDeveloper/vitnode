import {chromium} from "playwright"
const browser=await chromium.launch()
try{
 const page=await browser.newPage({viewport:{width:760,height:980}})
 page.on("pageerror",error=>console.log(error.message))
 page.on("response",response=>{if(response.status()>=400)console.log(response.status(),response.url())})
 await page.goto("http://127.0.0.1:4919/index.html")
 await page.getByText('Reveal text',{exact:true}).click({timeout:35000})
 await page.getByText('Hide text',{exact:true}).waitFor()
 await page.evaluate(()=>document.fonts.ready)
 for(const width of [760,375]){
   if(width===375)await page.getByText('Hide text',{exact:true}).click()
   await page.setViewportSize({width,height:1024})
   await page.waitForTimeout(500)
   const result=await page.locator("main > main").screenshot({type:'png',animations:'disabled'})
   console.log("PASSAGE-"+width+"-"+result.toString('base64'))
 }
}finally{await browser.close()}