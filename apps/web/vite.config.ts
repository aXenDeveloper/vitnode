import tailwindcss from '@tailwindcss/vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { prerenderRoutes, vitnode } from '@vitnode/core/framework/vite'
import { fumadocsMdx } from 'fumadocs-mdx/vite'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'

import { docsPrerenderPaths } from './src/docs/prerender.ts'
import { PRERENDERED_PATHS } from './src/site/prerender.ts'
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
      // On Workers, `/api/ws` is the `VitNodeRealtimeHub` Durable Object.
      webSocket: CLOUDFLARE ? { transport: 'cloudflare' } : true,
    }),
    nitro({
      preset: CLOUDFLARE ? 'cloudflare-module' : 'bun',
      // Wrangler uploads Nitro's modules as they are, so they are minified here.
      minify: CLOUDFLARE,
      prerender: {
        failOnError: true,
        // Docs are English-only: `/pl/docs/...` redirects in `src/server.ts`,
        // so only the unprefixed URLs are prerendered.
        routes: [
          ...prerenderRoutes({
            i18n: vitNodeConfig.i18n,
            paths: PRERENDERED_PATHS,
          }),
          ...docsPrerenderPaths(),
        ],
      },
    }),
    fumadocsMdx(),
    devtools(),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
})

export default config
