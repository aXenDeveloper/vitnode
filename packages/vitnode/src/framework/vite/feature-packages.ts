import type { Plugin } from "vite";

import { findFeaturePackages } from "@vitnode/api/lib/feature-packages";

/** Two copies of these would not share their React context or module state. */
const SHARED_PACKAGES = ["@vitnode/api", "@vitnode/core", "react", "react-dom"];

/**
 * Lets Vite build the features an app gets from packages. They ship their
 * TypeScript sources, which Node doesn't run from `node_modules` and the
 * dependency pre-bundling doesn't read, so they are built like the app's own.
 */
export const vitNodeFeaturePackages = ({
  appRoot,
}: {
  /** The app's root directory, where its `package.json` lives. */
  appRoot: string;
}): Plugin => ({
  config: () => {
    const names = findFeaturePackages(appRoot).map(
      ({ packageName }) => packageName,
    );
    if (names.length === 0) return undefined;

    return {
      optimizeDeps: { exclude: names },
      resolve: { dedupe: SHARED_PACKAGES },
      ssr: { noExternal: names },
    };
  },
  name: "vitnode:feature-packages",
});
