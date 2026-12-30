import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { vitnode } from "@vitnode/core/framework/vite";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

import { vitNodeConfig } from "./src/vitnode.config.ts";

const config = defineConfig({
  resolve: { tsconfigPaths: true },
  server: { strictPort: true },
  plugins: [
    vitnode({
      appRoot: import.meta.dirname,
      documentSecurity: vitNodeConfig.documentSecurity,
      webSocket: true,
    }),
    nitro({ rollupConfig: { external: [/^@sentry\//] } }),
    devtools(),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
});

export default config;
