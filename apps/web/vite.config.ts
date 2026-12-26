import tailwindcss from '@tailwindcss/vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { prerenderRoutes, vitnode } from '@vitnode/core/framework/vite'
import { docsVite } from '@vitnode/docs/vite'
import { fumadocsMdx } from 'fumadocs-mdx/vite'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'

import { docsMarkdownAssets, docsPrerenderPaths } from './src/docs/prerender.ts'
import { help } from './src/help.config.ts'
import { PRERENDERED_PATHS } from './src/site/prerender.ts'
import { vitNodeConfig } from './src/vitnode.config.ts'

// `bun run build:cloudflare` sets this: one Cloudflare Worker serves the site,
// the API and the realtime hub. Every other build is for Bun, which serves it
// locally with `bun run start`; `vite dev` runs on Bun through `bun --bun`.
const CLOUDFLARE = process.env.NITRO_PRESET === 'cloudflare-module'

const docsPaths = docsPrerenderPaths(CLOUDFLARE)
const marketingPaths = prerenderRoutes({
  i18n: vitNodeConfig.i18n,
  paths: PRERENDERED_PATHS,
})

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
      staticPrerenderPaths: CLOUDFLARE
        ? [
            ...(process.env.VITNODE_STATIC_MARKETING === '1'
              ? marketingPaths
              : []),
            ...(process.env.VITNODE_STATIC_DOCS === '1' ? docsPaths : []),
          ]
        : undefined,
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
      modules: CLOUDFLARE ? [docsMarkdownAssets] : [],
      prerender: {
        failOnError: true,
        // Docs are English-only: `/pl/docs/...` redirects in `src/server.ts`,
        // so only the unprefixed URLs are prerendered.
        routes: [...marketingPaths, ...docsPaths],
      },
    }),
    docsVite({
      ...help,
      existingMdx: true,
      stylesheet: '../docs/docs.css',
    }),
    fumadocsMdx({
      globalOptions: {
        mdxOptions: {
          rehypeCodeOptions: { addLanguageClass: true, icon: false },
        },
      },
    }),
    process.env.VITNODE_DEV_DEVTOOLS !== '0' && devtools(),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
})

export default config
