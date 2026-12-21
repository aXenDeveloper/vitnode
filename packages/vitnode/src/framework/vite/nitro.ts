// Also brings in `nitro/vite`'s typing of Vite's `config.nitro`, which the
// other VitNode plugins return from their `config` hooks.
import type { NitroPluginConfig } from "nitro/vite";
import type { Plugin } from "vite";

import type { DocumentSecurity } from "../../tanstack/start/document-headers";

import { vitNodePrerenderGuard } from "./prerender-guard";
import { vitNodePrerenderedPagesNitroModule } from "./prerendered-pages";
import { vitNodeStaticManifestNitroGuard } from "./static-manifest-guard";

/** The plugin `nitro()` from `nitro/vite` reads its configuration in. */
const NITRO_INIT_PLUGIN = "nitro:init";

const MISSING_NITRO = `[VitNode] Nitro is missing. Add nitro() from "nitro/vite" to the plugins in vite.config.ts, after vitnode():

  import { nitro } from "nitro/vite";

  plugins: [vitnode({ appRoot: import.meta.dirname }), nitro(), tanstackStart()]`;

const NITRO_BEFORE_VITNODE = `[VitNode] Put vitnode() before nitro() in vite.config.ts: Nitro reads VitNode's server routes, WebSocket and build settings when it starts, so they have to be registered first.`;

/**
 * What VitNode adds to the app's Nitro server: its build modules (the
 * prerender guard, the static manifest guard and the prerendered-pages map)
 * and `features.fastResponse: false`. Merged under the options passed to
 * `nitro()`, so the app's own values win and arrays are combined.
 *
 * Also checks that `nitro()` is in the plugins, after `vitnode()`.
 *
 * @throws When the config has no `nitro()` plugin, or lists it before
 * `vitnode()`.
 */
export const vitNodeNitro = (
  staticPaths?: readonly string[],
  security?: DocumentSecurity,
): Plugin => ({
  apply: (_config, { isPreview }) => !isPreview,
  config: () => {
    const nitro: NitroPluginConfig = {
      // srvx's `FastResponse` loses the status of a response rebuilt from
      // another response, which Hono does whenever a middleware sets a header
      // after the handler (`cors`), so every API error would reach the client
      // as `200`.
      features: { fastResponse: false },
      modules: [
        vitNodePrerenderGuard,
        vitNodeStaticManifestNitroGuard,
        // After the guard, so pages it fails are left where they are.
        vitNodePrerenderedPagesNitroModule(staticPaths, security),
      ],
    };

    return { nitro };
  },
  configResolved: config => {
    const names = config.plugins.map(plugin => plugin.name);
    const nitroIndex = names.indexOf(NITRO_INIT_PLUGIN);
    if (nitroIndex === -1) throw new Error(MISSING_NITRO);
    if (nitroIndex < names.indexOf("vitnode:nitro")) {
      throw new Error(NITRO_BEFORE_VITNODE);
    }
  },
  name: "vitnode:nitro",
});
