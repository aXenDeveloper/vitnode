import type { InlineConfig, Logger } from "tsdown";

import { realpathSync } from "node:fs";

import type { CompilerStep } from "./compiler-build";

import { listPackageEntries, runtimeImportsPlugin } from "./package-build";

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

/**
 * The tsdown configuration every standalone API app is built with.
 *
 * - `unbundle` with `root: "src"`: one output file per source module, so
 *   `src/index.ts` becomes `dist/index.js` - the file `vitnode start` runs -
 *   and a stack trace names the module it came from.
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
    entry: listPackageEntries(root),
    fixedExtension: false,
    format: "esm",
    globImport: false,
    inputOptions: options => ({
      ...options,
      transform: { ...options.transform, jsx: "react-jsx" },
    }),
    logLevel: "warn",
    outDir: API_OUT_DIR,
    platform: "node",
    plugins: [runtimeImportsPlugin],
    report: false,
    root: "src",
    target: "esnext",
    treeshake: false,
    tsconfig: API_TSCONFIG,
    unbundle: true,
  };
};
