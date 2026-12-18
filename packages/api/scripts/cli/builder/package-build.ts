import type { Dirent, FSWatcher } from "node:fs";
import type { InlineConfig, Logger, Rolldown, TsdownHandle } from "tsdown";

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { format } from "node:util";

import { toDisplayPath } from "../ui/format";

/**
 * How VitNode builds a plugin or adapter package with tsdown.
 *
 * Every package is built the same way, so there is no `tsdown.config.ts` to
 * write: each TypeScript module under `src` is compiled on its own (unbundle
 * mode) into `dist/src`, next to its `.d.ts`, because a package's wildcard
 * exports (`"./*": "./dist/src/*.js"`) make every module public - not only the
 * ones an `index.ts` happens to import.
 */

export type PackageBuildMode = "build" | "watch";

/** The tsdown API the CLI uses, loaded from the package being built. */
export interface TsdownApi {
  build: (config: InlineConfig) => Promise<TsdownHandle>;
}

export const PACKAGE_OUT_DIR = "dist";
export const PACKAGE_TSCONFIG = "tsconfig.build.json";
/** The only folder a package build writes to, and the only one it prunes. */
const OUTPUT_ROOT = "src";

/** Tests, type tests and their fixtures never reach `dist`. */
const isTestPath = (path: string): boolean =>
  /\.test(?:-d)?\.[cm]?[jt]sx?$/.test(path) ||
  path.startsWith("src/tests/") ||
  /(?:^|\/)__(?:tests|fixtures)__\//.test(path);

/** Compiled into `dist`; everything else under `src` is copied as it is. */
export const SCRIPT = /\.[cm]?[jt]sx?$/;
export const DECLARATION = /\.d\.[cm]?ts$/;
/**
 * A declaration or its map in `dist/src`. Those are written by `tsc`
 * (`declarations.ts`); everything else there belongs to the tsdown build.
 */
export const DECLARATION_OUTPUT = /\.d\.[cm]?ts(?:\.map)?$/;

/** Every file under `dir`, skipping dotfiles and dot-folders. */
const walk = (dir: string, visit: (path: string) => void) => {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const path = join(dir, entry.name);
    if (
      entry.isDirectory() ||
      (entry.isSymbolicLink() && statSync(path).isDirectory())
    )
      walk(path, visit);
    else visit(path);
  }
};

/**
 * Every file under `src` that reaches a build, as paths relative to the
 * project (`src/routes.ts`), sorted: all of them but tests and their fixtures.
 */
export const listSourceFiles = (root: string) => {
  const files: string[] = [];
  walk(join(root, OUTPUT_ROOT), path => {
    const file = toDisplayPath(relative(root, path));
    if (!isTestPath(file)) files.push(file);
  });

  return files.sort();
};

/**
 * Every module a package build compiles, e.g. `src/routes.ts`: each `.ts` and
 * `.tsx` file under `src` except declarations and tests.
 *
 * All of them, not only what an `index.ts` imports: the package's wildcard
 * exports make each one public.
 */
const isEntry = (file: string) =>
  /\.tsx?$/.test(file) && !DECLARATION.test(file);

export const listPackageEntries = (root: string): string[] =>
  listSourceFiles(root).filter(isEntry);

/**
 * Take one snapshot for the entries and the assets a package ships as they
 * are - locale JSON, CSS, email images - relative to the package root.
 *
 * Compiled modules import them relative to themselves
 * (`import("./en.json", { with: { type: "json" } })`), so each one is copied to
 * the same place under `dist`.
 */
const packageSources = (root: string) => {
  const files = listSourceFiles(root);

  return {
    assets: files.filter(file => !SCRIPT.test(file)),
    entries: files.filter(isEntry),
  };
};

const isRelative = (specifier: string) =>
  specifier.startsWith("./") || specifier.startsWith("../");

const contentOf = (output: Rolldown.OutputAsset | Rolldown.OutputChunk) =>
  output.type === "chunk" ? output.code : output.source;

export const sameAsOnDisk = (path: string, content: string | Uint8Array) => {
  if (!existsSync(path)) return false;
  const current = readFileSync(path);
  const next = typeof content === "string" ? Buffer.from(content) : content;

  return current.length === next.length && current.equals(next);
};

/**
 * Deletes every file under `dir` the caller owns but did not produce, then
 * empty folders, and returns how many files went. A file the other writer of
 * `dist/src` owns - JavaScript and assets, or declarations - is never touched.
 */
export const prune = (
  outDir: string,
  dir: string,
  keep: ReadonlySet<string>,
  owns: (fileName: string) => boolean,
): number => {
  let removed = 0;
  walk(join(outDir, dir), path => {
    const fileName = toDisplayPath(relative(outDir, path));
    if (owns(fileName) && !keep.has(fileName)) {
      rmSync(path);
      removed += 1;
    }
  });

  const removeEmpty = (current: string): boolean => {
    let empty = true;
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory() && removeEmpty(path)) continue;
      empty = false;
    }
    if (empty && current !== join(outDir, dir)) rmdirSync(current);

    return empty;
  };

  if (existsSync(join(outDir, dir))) removeEmpty(join(outDir, dir));

  return removed;
};

const SOURCE_MAP_COMMENT = /\n?\/\/# sourceMappingURL=\S+\s*$/;

/**
 * What VitNode adds on top of tsdown's own output:
 *
 * - Asset imports (`./en.json`, `./styles.css`) stay imports, and the files
 *   themselves are copied next to the compiled module.
 * - Only files whose content changed are written, so an app watching `dist`
 *   reloads for the module that changed - not for every file in the package.
 * - Files under `dist/src` the build no longer produces are deleted after a
 *   successful build, which handles deleted and renamed sources without ever
 *   emptying `dist` first. Nothing outside `dist/src` is touched, and neither
 *   are declarations, which `tsc` writes.
 * - Production builds ship no JavaScript source maps.
 * - A module's source map is on disk before the module that names it, and a
 *   map is deleted only after its module stops naming it. An app's dev server
 *   reads `dist` while the package rebuilds, and a `sourceMappingURL` pointing
 *   at a missing file is a warning on every load.
 */
const RUNTIME_PROVIDED_IMPORT = /^cloudflare:/;

export const runtimeImportsPlugin: Rolldown.Plugin = {
  name: "vitnode:runtime-imports",
  resolveId: {
    filter: { id: RUNTIME_PROVIDED_IMPORT },
    handler: id => ({ external: true, id }),
  },
};

/**
 * Keeps a relative import of a file that is not code (`./en.json`,
 * `./styles.css`) an import of that file, instead of letting the bundler turn
 * it into a module. The build copies the file next to the compiled module, so
 * the import - and anything else that reads the file by its path - finds it
 * where the source did.
 */
export const resolveAssetImport = (
  source: string,
  importer: string | undefined,
): null | { external: true; id: string } => {
  if (importer === undefined || !isRelative(source)) return null;
  // Only a file that exists under exactly that name: `./hello.module` names
  // `hello.module.ts`, a module, even though it reads like an extension.
  const path = resolve(dirname(importer), source.split("?")[0]);
  if (SCRIPT.test(path) || !existsSync(path) || !statSync(path).isFile())
    return null;

  return { external: true, id: source };
};

const assetStamp = (path: string) => {
  const stat = statSync(path, { throwIfNoEntry: false });

  return stat && [stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(":");
};

const packageOutputPlugin = ({
  assets,
  root,
  sourcemaps,
}: {
  assets: string[];
  root: string;
  sourcemaps: boolean;
}): Rolldown.Plugin => {
  // watchPackage restarts tsdown on adds and deletes. Between restarts,
  // retain only metadata, never buffers for every image and locale file.
  const copied = new Map<string, { input: string; output: string }>();
  const pending = new Map<string, string>();
  let produced = new Set<string>();

  return {
    buildStart() {
      for (const asset of assets) {
        this.addWatchFile(join(root, asset));
      }
    },
    generateBundle: {
      handler(options, bundle) {
        const outDir = options.dir ?? join(root, PACKAGE_OUT_DIR);

        pending.clear();
        for (const asset of assets) {
          const path = join(root, asset);
          const input = assetStamp(path);
          const previous = copied.get(asset);
          if (
            previous &&
            input === previous.input &&
            assetStamp(join(outDir, asset)) === previous.output
          )
            continue;
          if (input) pending.set(asset, input);
          this.emitFile({
            fileName: asset,
            source: readFileSync(path),
            type: "asset",
          });
        }

        if (!sourcemaps) {
          for (const file of Object.values(bundle)) {
            if (file.type !== "chunk") continue;
            file.code = file.code.replace(SOURCE_MAP_COMMENT, "\n");
            delete bundle[`${file.fileName}.map`];
          }
        }

        produced = new Set([...Object.keys(bundle), ...assets]);

        for (const [fileName, file] of Object.entries(bundle)) {
          const content = contentOf(file);
          if (sameAsOnDisk(join(outDir, fileName), content)) {
            delete bundle[fileName];
          } else if (file.type === "asset" && fileName.endsWith(".js.map")) {
            // Rolldown writes a chunk and its map in no set order.
            const path = join(outDir, fileName);
            mkdirSync(dirname(path), { recursive: true });
            writeFileSync(path, content);
            delete bundle[fileName];
          }
        }
      },
      order: "post",
    },
    name: "vitnode:package-output",
    resolveId: resolveAssetImport,
    writeBundle(options) {
      const outDir = options.dir ?? join(root, PACKAGE_OUT_DIR);
      prune(
        outDir,
        OUTPUT_ROOT,
        produced,
        fileName => !DECLARATION_OUTPUT.test(fileName),
      );
      for (const [asset, input] of pending) {
        const output = assetStamp(join(outDir, asset));
        if (output) copied.set(asset, { input, output });
      }
    },
  };
};

/**
 * A tsdown logger that keeps only what a developer acts on.
 *
 * tsdown's own lists every entry it compiles - over a thousand for core - and
 * clears the screen on each rebuild, which would wipe the type checker's output
 * running in the same terminal.
 */
export const createPackageLogger = (
  write: (type: "error" | "info" | "warn", message: string) => void,
): Logger => {
  // tsdown passes its config's name label first, `undefined` when unnamed.
  const text = (messages: unknown[]) =>
    messages
      .filter(message => message !== undefined)
      .map(message =>
        message instanceof Error ? message.message : format(message),
      )
      .join(" ");
  const warned = new Set<string>();

  return {
    clearScreen: () => undefined,
    error: (...messages: unknown[]) => {
      write("error", text(messages));
    },
    info: (...messages: unknown[]) => {
      const message = text(messages);
      if (/^(?:entry|target|tsconfig): /.test(message)) return;
      write("info", message);
    },
    level: "info",
    success: (...messages: unknown[]) => {
      write("info", text(messages));
    },
    warn: (...messages: unknown[]) => {
      write("warn", text(messages));
    },
    warnOnce: (...messages: unknown[]) => {
      const message = text(messages);
      if (warned.has(message)) return;
      if (warned.size >= 256) warned.clear();
      warned.add(message);
      write("warn", message);
    },
  };
};

/**
 * The one tsdown configuration every VitNode package is built with.
 *
 * - `unbundle` with `root: "."`: one output file per source module, keeping
 *   the `dist/src/` prefix the package's exports point at.
 * - Every package import stays external, exactly as written - React, Hono,
 *   Drizzle, `@vitnode/core`, workspace packages and dev dependencies alike. A
 *   package's dependencies belong to the app that installs it. Modules the
 *   runtime provides (`cloudflare:workers`) stay external without a lookup.
 * - `@/` aliases are resolved through `tsconfig.build.json`.
 * - No declarations: `tsc` type checks the package anyway, so the same program
 *   emits them (`declarations.ts`) instead of tsdown building a second one.
 * - No tree shaking, no `import.meta.glob` expansion and an `esnext` target:
 *   modules keep their side effects and syntax, and the app's bundler does the
 *   rest, as it did with SWC.
 */
export const packageTsdownConfig = ({
  logger,
  mode,
  root: packageRoot,
  sources,
}: {
  logger: Logger;
  mode: PackageBuildMode;
  root: string;
  sources?: ReturnType<typeof packageSources>;
}): InlineConfig => {
  const root = realpathSync(packageRoot);
  const { entries, assets } = sources ?? packageSources(root);
  const sourcemaps =
    mode === "watch" &&
    !["0", "false"].includes(
      (process.env.VITNODE_DEV_SOURCEMAPS ?? "").trim().toLowerCase(),
    );

  return {
    checks: { bundlerTimings: false },
    clean: false,
    config: false,
    customLogger: logger,
    cwd: root,
    deps: { neverBundle: true },
    dts: false,
    entry: entries,
    fixedExtension: false,
    format: "esm",
    globImport: false,
    inputOptions: options => ({
      ...options,
      transform: { ...options.transform, jsx: "react-jsx" },
    }),
    logLevel: "warn",
    minify: mode === "build",
    outDir: PACKAGE_OUT_DIR,
    // The helper rolldown emits for `import * as ns` stays inside `dist/src`.
    outputOptions: options => ({
      ...options,
      virtualDirname: `${OUTPUT_ROOT}/_virtual`,
    }),
    platform: "neutral",
    plugins: [
      runtimeImportsPlugin,
      packageOutputPlugin({ assets, root, sourcemaps }),
    ],
    report: false,
    root: ".",
    sourcemap: sourcemaps,
    target: "esnext",
    treeshake: false,
    tsconfig: PACKAGE_TSCONFIG,
    unbundle: true,
    watch: mode === "watch",
  };
};

/** How long `watchPackage` waits for a burst of file changes - a branch switch - to settle. */
const SETTLE_MS = 200;

/**
 * A package's JavaScript and assets in watch mode, kept running across changes
 * to the set of files under `src`.
 *
 * tsdown rebuilds on every edit by itself. A file added or deleted is
 * different: the entries are fixed when a build starts, so the build is
 * replaced with one over the new list. tsdown can restart itself on a glob
 * entry, but it re-reads the glob while its new watcher is not yet listening,
 * and a file deleted in between leaves it failing on a missing entry until the
 * next change - this watches `src` on its own instead, without gaps, and
 * checks the list again after every start.
 */
export const watchPackage = async ({
  logger,
  root,
  tsdown,
}: {
  logger: Logger;
  root: string;
  tsdown: TsdownApi;
}): Promise<{ close: () => Promise<void> }> => {
  // A deleted module fails the running build on its missing entry a moment
  // before the restart below replaces it - an error nobody has to act on.
  const quiet: Logger = {
    ...logger,
    error: (...messages: unknown[]) => {
      const text = messages
        .map(message => (message instanceof Error ? message.message : message))
        .join(" ");
      if (!text.includes("UNRESOLVED_ENTRY")) logger.error(...messages);
    },
  };
  let current: null | TsdownHandle = null;
  let built = "";
  let closed = false;

  const sync = async () => {
    while (!closed) {
      const sources = packageSources(root);
      const signature = JSON.stringify(sources);
      if (signature === built) return;
      await current?.watch.close();
      current = null;
      if (closed) return;
      current = await tsdown.build(
        packageTsdownConfig({ logger: quiet, mode: "watch", root, sources }),
      );
      built = signature;
    }
  };

  // Every restart runs after the previous one, so two never overlap.
  let pending: Promise<void> = Promise.resolve();
  let timer: NodeJS.Timeout | undefined;
  const watcher: FSWatcher = watch(
    join(root, OUTPUT_ROOT),
    { recursive: true },
    (event, fileName) => {
      // tsdown already handles edits. Only a change to the set of paths
      // (or a notification without a name) needs a fresh directory walk.
      if (event === "change" && fileName !== null) return;
      clearTimeout(timer);
      timer = setTimeout(() => {
        pending = pending.then(sync).catch((error: unknown) => {
          quiet.error(error);
        });
      }, SETTLE_MS);
    },
  );

  try {
    pending = sync();
    await pending;
  } catch (error) {
    watcher.close();
    throw error;
  }

  return {
    close: async () => {
      closed = true;
      clearTimeout(timer);
      watcher.close();
      await pending;
      await current?.watch.close();
    },
  };
};
