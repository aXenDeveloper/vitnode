import tailwindcss from '@tailwindcss/vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { vitnode } from '@vitnode/core/framework/vite'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'

import { vitNodeConfig } from './src/vitnode.config.ts'

// `bun run build:cloudflare` sets this: one Cloudflare Worker serves the site,
// the API and the realtime hub. Every other build is for Bun, which serves it
// locally with `bun run start`; `vite dev` runs on Bun through `bun --bun`.
const CLOUDFLARE = process.env.NITRO_PRESET === 'cloudflare-module'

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
      // On Workers, `/api/ws` is the `VitNodeRealtimeHub` Durable Object.
      webSocket: CLOUDFLARE ? { transport: 'cloudflare' } : true,
    }),
    nitro({
      preset: CLOUDFLARE ? 'cloudflare-module' : 'bun',
      // Wrangler uploads Nitro's modules as they are, so they are minified here.
      minify: CLOUDFLARE,
      // workerd treats every named export as an entry point. Keep shared
      // chunk constants out of the Worker entry.
      rolldownConfig: CLOUDFLARE
        ? {
            preserveEntrySignatures: 'strict',
            output: { strictExecutionOrder: true },
          }
        : {},
    }),
    process.env.VITNODE_DEV_DEVTOOLS !== '0' && devtools(),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
})

export default config
