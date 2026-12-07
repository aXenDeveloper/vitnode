import type { NitroModule } from "nitro/types";
import type { Plugin } from "vite";

import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const MANIFEST_FILE = "site.webmanifest";

const MESSAGE =
  "would hide the runtime /site.webmanifest, so builds leave it out. Delete it and move its values to `webApp` in vitnode.config.ts.";

/**
 * Warns while `public/site.webmanifest` exists. Static files are served
 * before the server entry, so the file would hide `withSiteManifest` and
 * every AdminCP → System → General change with it. In dev, Vite still serves
 * it; builds leave it out with {@link vitNodeStaticManifestNitroGuard}.
 */
export const vitNodeStaticManifestGuard = ({
  appRoot,
}: {
  appRoot: string;
}): Plugin => ({
  configResolved: config => {
    const file = join(
      config.publicDir || join(appRoot, "public"),
      MANIFEST_FILE,
    );
    if (!existsSync(file)) return;
    config.logger.warn(`[vitnode] ${file} ${MESSAGE}`, { timestamp: true });
  },
  name: "vitnode:static-manifest-guard",
});

/**
 * Leaves `site.webmanifest` out of every public asset directory Nitro serves
 * at the root - the app's `public/` and Vite's client output - so a build
 * always answers `/site.webmanifest` from `withSiteManifest`, on Node and on
 * Cloudflare alike. Other files and nested paths are untouched.
 */
export const vitNodeStaticManifestNitroGuard: NitroModule = {
  name: "vitnode:static-manifest-guard",
  setup: nitro => {
    // Runs after the Vite integration has registered its client output.
    nitro.hooks.hook("build:before", () => {
      for (const asset of nitro.options.publicAssets) {
        if (asset.baseURL && asset.baseURL !== "/") continue;
        const dir = resolve(nitro.options.rootDir, asset.dir);
        // An absolute path resolves to `site.webmanifest` relative to `dir`,
        // whichever directory Nitro matches it against.
        // `false` turns Nitro's default ignore list off for this directory.
        const own = asset.ignore ?? nitro.options.ignore;
        asset.ignore = [...(own || []), join(dir, MANIFEST_FILE)];
      }
    });
  },
};
