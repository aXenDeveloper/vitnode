import { join } from "node:path";
import { defineConfig } from "tsdown";

/**
 * The `vitnode` CLI (`dist/scripts/scripts.js`, run by `cli.mjs`) and the watch
 * runner `vitnode dev` starts in a plugin package, and the process `vitnode
 * check --try` runs the app's API in.
 *
 * Only `dist/scripts` is cleaned: `dist/src` next to it belongs to the package
 * build (`vitnode build`), which this build must never delete.
 */
export default defineConfig({
  clean: ["dist/scripts"],
  // The project skills `vitnode skills` installs. `create-vitnode-app` owns
  // them, and both packages ship the same files.
  copy: {
    from: join(
      import.meta.dirname,
      "../create-vitnode-app/copy-of-vitnode-app/agents/skills",
    ),
    to: "dist/scripts",
  },
  deps: { neverBundle: ["jiti"] },
  dts: false,
  entry: ["scripts/scripts.ts", "scripts/package-watch.ts", "scripts/trial.ts"],
  fixedExtension: false,
  format: "esm",
  minify: true,
  outDir: "dist/scripts",
  platform: "node",
  target: "esnext",
});
