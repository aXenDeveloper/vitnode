import tailwindcss from '@tailwindcss/vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { vitnode } from '@vitnode/core/framework/vite'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'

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
    nitro({ preset: 'bun' }),
    // Console piping keeps a request open in every tab. Browsers allow 6 per
    // host, so the 7th tab would never load.
    process.env.VITNODE_DEV_DEVTOOLS !== '0' &&
      devtools({ consolePiping: { enabled: false } }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
})

export default config
