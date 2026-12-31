import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import {resolve} from 'node:path'
export default {root:resolve('packages/vitnode'),plugins:[react(),tailwind()],resolve:{alias:{'@':resolve('packages/vitnode/src')},dedupe:['react','react-dom','use-intl']},server:{fs:{allow:[process.cwd()]}}}