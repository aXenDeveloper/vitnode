import type { InlineConfig, Logger, Rolldown } from "tsdown";

import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";

import type { CompilerStep } from "./compiler-build";

import {
  DECLARATION,
  listSourceFiles,
  resolveAssetImport,
  runtimeImportsPlugin,
  SCRIPT,
} from "./package-build";

/**
 * How VitNode builds a standalone API app for Node.
 *
 * `tsc` used to compile it and `tsc-alias` then rewrote the `@/` imports `tsc`
 * leaves as they are - two passes over the project, the second one over the
 * first one's output. tsdown resolves the aliases while it compiles, so one
 * pass writes `dist`, and `tsc` only checks the types next to it.
 */

export const API_OUT_DIR = "dist";
export const API_TSCONFIG = "tsconfig.json";

/** The type check of an API app: the full `tsc` program, without output. */
export const apiTypeCheckStep = (): CompilerStep => ({
  args: ["--noEmit", "-p", API_TSCONFIG],
  bin: { name: "tsc", package: "typescript" },
  label: "Checking types",
});

const SOURCE_ROOT = "src";
/**
 * CommonJS modules. The build writes ES modules only, so a `.cts` source is
 * not compiled; write it as `.mts`, or ship a `.cjs` file.
 */
const COMMONJS = /\.c[jt]s$/;

/**
 * Every module of an API app: each script under `src` - `.ts`, `.tsx`, `.mts`
 * and their JavaScript counterparts - except declarations and tests.
 *
 * All of them, not only what `index.ts` imports: a script started on its own
 * (`node dist/job.mjs`, a worker, a cron entry) has to be in `dist` too, as it
 * was when `tsc` compiled the folder.
 */
export const listApiEntries = (root: string): string[] =>
  listSourceFiles(root).filter(
    file =>
      SCRIPT.test(file) && !DECLARATION.test(file) && !COMMONJS.test(file),
  );

/**
 * The files under `src` an API app ships as they are, e.g. `src/data.json` -
 * a hand-written `.cjs` module among them, which runs as it is.
 */
export const listApiAssets = (root: string): string[] =>
  listSourceFiles(root).filter(
    file => !SCRIPT.test(file) || file.endsWith(".cjs"),
  );

/**
 * Copies everything under `src` that is not code to the same place under
 * `dist`, and keeps imports of those files imports.
 *
 * An API reads such files by path as often as it imports them -
 * `readFile(new URL("./data.json", import.meta.url))` - so each one has to
 * exist next to the compiled module under its own name. Left to the bundler,
 * an imported JSON file becomes `data.json.js` and one that is only read is
 * not written at all.
 */
const apiAssetsPlugin = (root: string): Rolldown.Plugin => ({
  buildStart() {
    for (const asset of listApiAssets(root)) {
      this.addWatchFile(join(root, asset));
    }
  },
  generateBundle() {
    for (const asset of listApiAssets(root)) {
      this.emitFile({
        fileName: asset.slice(SOURCE_ROOT.length + 1),
        source: readFileSync(join(root, asset)),
        type: "asset",
      });
    }
  },
  name: "vitnode:api-assets",
  resolveId: resolveAssetImport,
});

/**
 * The tsdown configuration every standalone API app is built with.
 *
 * - `unbundle` with `root: "src"`: one output file per source module, so
 *   `src/index.ts` becomes `dist/index.js` - the file `vitnode start` runs -
 *   and a stack trace names the module it came from. A module keeps the
 *   extension `tsc` gave it: `job.mts` becomes `job.mjs`.
 * - Files that are not code are copied alongside (`apiAssetsPlugin`).
 * - Every package import stays external: the app's `node_modules` are right
 *   there at runtime. Modules the runtime provides stay external too.
 * - `@/` aliases are resolved through `tsconfig.json`; JSX (email templates)
 *   uses React's automatic runtime, whatever the tsconfig says for editors.
 * - `dist` is emptied first: it holds nothing but this build's output, and a
 *   deleted source must not leave its module behind.
 * - Not minified and not tree-shaken: it runs on a server, and readable
 *   output is worth more there than its size.
 */
export const apiTsdownConfig = ({
  logger,
  root: projectRoot,
}: {
  logger: Logger;
  root: string;
}): InlineConfig => {
  const root = realpathSync(projectRoot);

  return {
    checks: { bundlerTimings: false },
    clean: true,
    config: false,
    customLogger: logger,
    cwd: root,
    deps: { neverBundle: true },
    dts: false,
    entry: listApiEntries(root),
    fixedExtension: false,
    format: "esm",
    globImport: false,
    inputOptions: options => ({
      ...options,
      transform: { ...options.transform, jsx: "react-jsx" },
    }),
    logLevel: "warn",
    outDir: API_OUT_DIR,
    // `job.mts` is `job.mjs`, as `tsc` named it - what a script that starts it
    // by path expects.
    outputOptions: options => ({
      ...options,
      entryFileNames: chunk =>
        /\.m[jt]s$/.test(chunk.facadeModuleId ?? "")
          ? "[name].mjs"
          : "[name].js",
    }),
    platform: "node",
    plugins: [runtimeImportsPlugin, apiAssetsPlugin(root)],
    report: false,
    root: SOURCE_ROOT,
    target: "esnext",
    treeshake: false,
    tsconfig: API_TSCONFIG,
    unbundle: true,
  };
};
