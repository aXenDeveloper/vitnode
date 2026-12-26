import fs from 'node:fs'
import {compile} from 'tailwindcss'
const source=f=>fs.readFileSync(f,"utf8")
const styles=source("node_modules/tailwindcss/index.css")+"\n"+source("node_modules/tw-animate-css/dist/tw-animate.css")+"\n@custom-variant dark (&:is(.dark *));\n"+source("src/shadcn.css")+"\n"+source("src/theme.css")+'\n@font-face{font-family:Geist;font-style:normal;font-weight:100 900;font-display:swap;src:url("/font.woff2") format("woff2")} @layer base{ * { @apply border-border outline-ring/50; } body { @apply bg-background text-foreground; font-family: Geist, sans-serif; } }'
const compiler=await compile(styles)
const names=new Set()
for(const file of [...fs.readdirSync("src/components",{recursive:true}).map(f=>"src/components/"+f),"entry.tsx","src/views/files/files-table.tsx"]){
 if(!file.endsWith(".tsx")&&!file.endsWith(".ts"))continue
 for(const name of source(file).split(/[\s"`]+/))names.add(name)
}
fs.writeFileSync("styles.css",compiler.build([...names]))