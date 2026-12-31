import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import {resolve} from 'node:path'
export default {root:resolve('packages/vitnode'),plugins:[{name:'api-sources',enforce:'pre',async resolveId(id,from){const rel=id.startsWith('@vitnode/api/')?id.slice(13):id.startsWith('@/')&&from?.includes('/packages/api/')?id.slice(2):null;if(rel)return this.resolve(resolve('packages/api/src',rel),from,{skipSelf:true})}},react(),tailwind()],resolve:{tsconfigPaths:true,dedupe:['react','react-dom','use-intl']},server:{fs:{allow:[process.cwd()]}}}