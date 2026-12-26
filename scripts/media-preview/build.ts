import path from "node:path"
const base=process.cwd();
const build=await Bun.build({entrypoints:["./entry.tsx"],target:"browser",outdir:base,minify:true,define:{"process.env.NODE_ENV":JSON.stringify("production")},plugins:[{name:"fixture",setup(build){
 build.onResolve({filter:/^@\/tanstack\/fetcher$/},()=>({path:path.resolve(base,"fetcher.ts")}))
 build.onResolve({filter:/^@vitnode\/api\//},({path:p})=>({path:path.resolve(base,"api",p.slice(13)+".ts")}))
}}]})
for(const log of build.logs)console.log(log.message,log.position)
if(!build.success)process.exit(1)