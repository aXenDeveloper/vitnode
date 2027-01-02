import type { Plugin } from "vite";

import type { DocumentSecurity } from "../../tanstack/start/document-headers";
import type { VitNodeEnvOptions } from "./env";
import type { VitNodePluginRoutesOptions } from "./plugin-routes";

import { vitNodeClientChunks } from "./client-chunks";
import { vitNodeDevError } from "./dev-error";
import { vitNodeEnv } from "./env";
import { vitNodeFeaturePackages } from "./feature-packages";
import { vitNodeNitro } from "./nitro";
import { vitNodeOptimizeDeps } from "./optimize-deps";
import { vitNodePluginRoutes } from "./plugin-routes";
import { vitNodeSsrExternals } from "./ssr-externals";
import { vitNodeStaticManifestGuard } from "./static-manifest-guard";
import { vitNodeTailwindSources } from "./tailwind-sources";
import { vitNodeWebSocket } from "./websocket";

/** Options of the {@link vitnode} Vite plugin. */
export interface VitNodeViteOptions
  extends VitNodeEnvOptions, VitNodePluginRoutesOptions {
  /** Use vitNodeConfig.documentSecurity for prerendered HTML and Cloudflare assets. */
  documentSecurity?: DocumentSecurity;
  /**
   * Exact public paths to serve directly as static assets after prerendering.
   * Include each locale. Changes to AdminCP menus or general settings require
   * a rebuild for these pages. Other pages keep runtime revalidation.
   */
  staticPrerenderPaths?: readonly string[];
}

/**
 * VitNode's Vite plugins for a TanStack Start app, in one call: environment
 * variables, dependency pre-bundling, SSR externals, Tailwind sources for the
 * installed packages, the generated plugin registries, the development error
 * page, the WebSocket route, and what VitNode adds to Nitro.
 *
 * Nitro itself is the app's own plugin: add `nitro()` from `nitro/vite` right
 * after `vitnode()`, and pass Nitro's options (`preset`, `prerender`,
 * `rollupConfig`, `routeRules`, `handlers`, ...) to it. VitNode merges its own
 * under them: the SSR externals in a build, the development error page in
 * `vite dev`, the `/api/ws` route with `webSocket`, and
 * `features.fastResponse: false` - srvx's `FastResponse` loses the status of
 * a response Hono rebuilds after `cors`, so every API error would reach the
 * client as `200`. Arrays are combined, so your `handlers` are kept alongside
 * VitNode's.
 *
 * A prerendered page that rendered only a `<Suspense>` fallback, because part
 * of it threw on the server, is reported as failed and not written, so it is
 * server-rendered at runtime rather than served as a skeleton. Set
 * `prerender.failOnError` in `nitro()` to fail the build instead.
 *
 * Add it before `nitro()` and `tanstackStart()` in `vite.config.ts`.
 *
 * @throws When `nitro()` is missing from the plugins or comes before
 * `vitnode()`, and when given the `nitro` option `vitnode()` no longer takes.
 *
 * @example
 * ```ts
 * import { tanstackStart } from "@tanstack/react-start/plugin/vite";
 * import { vitnode } from "@vitnode/core/framework/vite";
 * import { nitro } from "nitro/vite";
 * import { defineConfig } from "vite";
 *
 * export default defineConfig({
 *   plugins: [
 *     vitnode({ appRoot: import.meta.dirname }),
 *     nitro({ rollupConfig: { external: [/^@sentry\//] } }),
 *     tanstackStart(),
 *   ],
 * });
 * ```
 */
export const vitnode = (options: VitNodeViteOptions): Plugin[] => {
  // Configs written before Nitro became the app's own plugin: without this,
  // their preset and prerender settings would be dropped without a word.
  if ("nitro" in options) {
    throw new Error(
      '[VitNode] vitnode() no longer takes `nitro`. Move those options to nitro() from "nitro/vite", added to the plugins right after vitnode().',
    );
  }
  const { appRoot, clientEnv, hostRoutesDir, webSocket } = options;

  return [
    vitNodeEnv({ clientEnv, webSocket }),
    vitNodeOptimizeDeps(),
    vitNodeClientChunks(),
    vitNodeSsrExternals({ appRoot }),
    vitNodeFeaturePackages({ appRoot }),
    vitNodeTailwindSources({ appRoot }),
    vitNodePluginRoutes({ appRoot, hostRoutesDir }),
    vitNodeDevError(),
    vitNodeStaticManifestGuard({ appRoot }),
    vitNodeWebSocket({ webSocket }),
    vitNodeNitro(options.staticPrerenderPaths, options.documentSecurity),
  ];
};
