import tailwindcss from '@tailwindcss/vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { vitnode } from '@vitnode/core/framework/vite'
import { docsVite } from '@vitnode/docs/vite'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'

import { help } from './src/help.config.ts'
import { vitNodeConfig } from './src/vitnode.config.ts'

const config = defineConfig({
  resolve: {
    alias: [{ find: /^@\//, replacement: `${import.meta.dirname}/src/` }],
    tsconfigPaths: true,
  },
  server: { strictPort: true },
  plugins: [
    vitnode({
      appRoot: import.meta.dirname,
      documentSecurity: vitNodeConfig.documentSecurity,
      webSocket: true,
    }),
    docsVite({ ...help, stylesheet: '../help.css' }),
    nitro({ preset: 'bun' }),
    process.env.VITNODE_DEV_DEVTOOLS !== '0' && devtools(),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
})

export default config
