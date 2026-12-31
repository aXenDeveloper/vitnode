import tailwind from '@tailwindcss/vite'
import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {resolve} from 'node:path'
export default defineConfig({
  resolve: {
    dedupe: ['react','react-dom','use-intl','@tanstack/react-query'],
    tsconfigPaths: true,
    alias: [
      { find: '@vitnode/core/tanstack/fetcher', replacement: resolve('fixture.ts') },
      { find: '@vitnode/core/tanstack/auth', replacement: resolve('fixture.ts') },
      { find: '@vitnode/core/components', replacement: resolve('../../packages/vitnode/src/components') },
      { find: '@/protected', replacement: resolve('../../plugins/forum/src/protected') },
      { find: '@/manifest.gen', replacement: resolve('../../plugins/forum/src/manifest.gen.ts') }
    ]
  },
  plugins:[tailwind(),react()]
})