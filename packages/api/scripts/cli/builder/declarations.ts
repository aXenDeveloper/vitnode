import type { ChildProcess } from "node:child_process";
import type { FSWatcher } from "node:fs";
import type { StringLiteral } from "oxc-parser";

import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  statSync,
  watch,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline";
import { parseSync, Visitor } from "oxc-parser";

import type { Edit } from "../generate/ast";
import type { CompilerStep } from "./compiler-build";

import { applyEdits } from "../generate/ast";
import { findPackageRoot, resolveBin } from "../project/packages";
import { plural, toDisplayPath } from "../ui/format";
import { withDeclarationSlot } from "./declaration-slots";
import {
  DECLARATION,
  DECLARATION_OUTPUT,
  listPackageEntries,
  PACKAGE_OUT_DIR,
  PACKAGE_TSCONFIG,
  prune,
  sameAsOnDisk,
} from "./package-build";

/**
 * How a package's declarations (`.d.ts`) are written.
 *
 * One TypeScript program does two jobs: it type checks the package and emits
 * its declarations. Letting tsdown emit them would build a second program of
 * its own, doubling the compiler's memory and time on every build and save.
 *
 * `tsc` cannot write them straight into `dist/src`, for two reasons:
 *
 * - It keeps import specifiers as they were written. A package's sources import
 *   through the `@/` alias and without file extensions; a consumer of the
 *   published `.d.ts` knows neither that alias nor - under Node's module
 *   resolution - how to find `./math` when the file is `./math.js`.
 * - It rewrites every file on every run, and an app watching `dist` would
 *   reload for all of them.
 *
 * So `tsc` writes into a staging folder, and `syncDeclarations` copies what
 * changed into `dist/src` with every specifier resolved to the relative,
 * extension-bearing path of the module it names.
 */

/**
 * Where `tsc` writes a package's declarations before they reach `dist/src`,
 * together with its incremental build info.
 *
 * It is kept between runs: a later run, of `vitnode build` or `vitnode dev`,
 * re-checks and re-emits only what changed. Inside `node_modules/.cache`
 * because nothing there is published or committed; keyed by the package path
 * because one `node_modules` can be shared by several roots (a symlinked
 * install, a test fixture).
 */
export const declarationsStagingDir = (root: string): string => {
  const real = realpathSync(root);
  const key = createHash("sha256").update(real).digest("hex").slice(0, 12);

  return join(real, "node_modules", ".cache", "vitnode", `declarations-${key}`);
};

/**
 * The `tsc` run that type checks a package and emits its declarations into
 * `staging`.
 *
 * - `check: false` adds `--noCheck`: declarations only, for a watcher that was
 *   asked not to type check. A fraction of the time and memory.
 * - `watch` keeps the program alive (`tsc --watch`), re-checking on every
 *   save.
 *
 * The emit options are passed explicitly, so they hold whatever the package's
 * tsconfig says - a generated `tsconfig.build.json` does not set them.
 */
export const declarationsStep = ({
  check = true,
  listFiles = false,
  staging,
  watch = false,
}: {
  check?: boolean;
  /** Also print every file of the program, for the declaration watcher. */
  listFiles?: boolean;
  staging: string;
  watch?: boolean;
}): CompilerStep => ({
  args: [
    "-p",
    PACKAGE_TSCONFIG,
    "--noEmit",
    "false",
    "--declaration",
    "--emitDeclarationOnly",
    "--declarationMap",
    "--rootDir",
    ".",
    "--outDir",
    staging,
    "--incremental",
    "--tsBuildInfoFile",
    join(staging, ".tsbuildinfo"),
    ...(check ? [] : ["--noCheck"]),
    ...(listFiles ? ["--listFiles"] : []),
    ...(watch ? ["-w", "--preserveWatchOutput"] : []),
  ],
  bin: { name: "tsc", package: "typescript" },
  label: check
    ? "Checking types and writing declarations"
    : "Writing declarations",
});

/** One `paths` entry of a tsconfig: `@/*` -> `<root>/src/*`. */
export interface PathAlias {
  prefix: string;
  suffix: string;
  /** Absolute targets, each with the `*` still in place. */
  targets: string[];
  wildcard: boolean;
}

/**
 * The `paths` of a package's `tsconfig.build.json`, as `tsc` resolves them
 * through `extends` (`tsc --showConfig`), longest prefix first.
 *
 * Targets are taken relative to `baseUrl`, or to the package folder without
 * one - where a package's own `tsconfig.json` declares them.
 */
export const readPathAliases = (root: string): PathAlias[] => {
  let config: {
    compilerOptions?: { baseUrl?: string; paths?: Record<string, string[]> };
  };
  try {
    config = JSON.parse(
      execFileSync(
        process.execPath,
        [
          resolveBin(root, "typescript", "tsc"),
          "-p",
          PACKAGE_TSCONFIG,
          "--showConfig",
        ],
        { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
      ),
    ) as typeof config;
  } catch {
    // A tsconfig `tsc` cannot read fails the compile itself, with its message.
    return [];
  }

  const base = resolve(root, config.compilerOptions?.baseUrl ?? ".");

  return Object.entries(config.compilerOptions?.paths ?? {})
    .map(([pattern, targets]) => {
      const star = pattern.indexOf("*");

      return {
        prefix: star === -1 ? pattern : pattern.slice(0, star),
        suffix: star === -1 ? "" : pattern.slice(star + 1),
        targets: targets.map(target => resolve(base, target)),
        wildcard: star !== -1,
      };
    })
    .sort((a, b) => b.prefix.length - a.prefix.length);
};

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

const isRelative = (specifier: string) =>
  specifier.startsWith("./") || specifier.startsWith("../");

/** `.ts` -> `.js`, `.mts` -> `.mjs`, `.cts` -> `.cjs`, declarations included. */
const TYPESCRIPT_FILE = /(?:\.d)?\.([cm]?)tsx?$/;
const JAVASCRIPT_FILE = /\.([cm]?)jsx?$/;

/**
 * The file a module path names, as its compiled output: `<dir>/math` ->
 * `<dir>/math.js`, `<dir>/pages` -> `<dir>/pages/index.js`, `<dir>/en.json` as
 * it is. `null` when no source matches.
 */
const resolveOutput = (path: string): null | string => {
  if (isFile(path)) {
    const typescript = TYPESCRIPT_FILE.exec(path);

    return typescript === null
      ? path
      : `${path.slice(0, -typescript[0].length)}.${typescript[1]}js`;
  }

  // Written with its output extension already: `./math.js` for `math.ts`.
  const javascript = JAVASCRIPT_FILE.exec(path);
  if (javascript !== null) {
    const stem = path.slice(0, -javascript[0].length);
    const kind = javascript[1];
    const sources = [`.${kind}ts`, `.${kind}tsx`, `.d.${kind}ts`];
    if (sources.some(extension => isFile(stem + extension)))
      return `${stem}.${kind}js`;
  }

  for (const [source, output] of [
    [".ts", ".js"],
    [".tsx", ".js"],
    [".d.ts", ".js"],
    [".mts", ".mjs"],
    [".cts", ".cjs"],
  ]) {
    if (isFile(path + source)) return path + output;
  }

  for (const index of ["index.ts", "index.tsx", "index.d.ts"]) {
    if (isFile(join(path, index))) return join(path, "index.js");
  }

  return null;
};

const matchAlias = (
  specifier: string,
  aliases: readonly PathAlias[],
): null | string[] => {
  for (const alias of aliases) {
    if (!alias.wildcard) {
      if (specifier === alias.prefix) return alias.targets;
      continue;
    }
    if (
      specifier.length >= alias.prefix.length + alias.suffix.length &&
      specifier.startsWith(alias.prefix) &&
      specifier.endsWith(alias.suffix)
    ) {
      const matched = specifier.slice(
        alias.prefix.length,
        specifier.length - alias.suffix.length,
      );

      return alias.targets.map(target => target.replace("*", matched));
    }
  }

  return null;
};

/**
 * Whether a declaration file can name a module of its own package at all - a
 * quoted relative path or alias. Most files that do not are spared the parse.
 */
const mayNameLocalModule = (
  code: string,
  aliases: readonly PathAlias[],
): boolean =>
  /["']\.\.?\//.test(code) ||
  aliases.some(
    alias =>
      code.includes(`"${alias.prefix}`) || code.includes(`'${alias.prefix}`),
  );

/**
 * Rewrites the module specifiers of one emitted declaration file so they hold
 * for whoever installs the package: an alias (`@/lib/math`) and an
 * extensionless relative import (`./math`) both become the relative path of
 * the compiled module (`./lib/math.js`). Package imports are left alone, and
 * so is anything that names no source file.
 *
 * Only real specifiers are touched - the string of an `import`/`export ... from`,
 * an `import("...")` type and an `import x = require("...")` - found in the
 * parsed file, never by pattern: a string literal type or a comment that
 * merely reads like an import is part of the package's public types and stays
 * as written. A file that does not parse is returned unchanged.
 *
 * `source` is the module's path under the package, e.g. `src/uses-alias.ts` -
 * `dist/src` mirrors `src`, so a path relative to the source is the path
 * relative to its output.
 */
const rewriteDeclarationSpecifiers = ({
  aliases,
  code,
  root,
  source,
}: {
  aliases: readonly PathAlias[];
  code: string;
  root: string;
  source: string;
}): string => {
  if (!mayNameLocalModule(code, aliases)) return code;

  const parsed = parseSync(`${source}.d.ts`, code, {
    lang: "dts",
    sourceType: "module",
  });
  if (parsed.errors.length > 0) return code;

  const from = dirname(join(root, source));
  const edits: Edit[] = [];

  const rewrite = (node: null | undefined | { type: string }) => {
    if (node?.type !== "Literal") return;
    const literal = node as StringLiteral;
    if (typeof literal.value !== "string") return;

    const specifier = literal.value;
    const candidates = isRelative(specifier)
      ? [resolve(from, specifier)]
      : matchAlias(specifier, aliases);
    if (candidates === null) return;

    for (const candidate of candidates) {
      const output = resolveOutput(candidate);
      if (output === null) continue;
      const path = toDisplayPath(relative(from, output));
      const quote = code[literal.start] === "'" ? "'" : '"';

      edits.push({
        end: literal.end,
        start: literal.start,
        text: `${quote}${isRelative(path) ? path : `./${path}`}${quote}`,
      });

      return;
    }
  };

  new Visitor({
    ExportAllDeclaration(node) {
      rewrite(node.source);
    },
    ExportNamedDeclaration(node) {
      rewrite(node.source);
    },
    ImportDeclaration(node) {
      rewrite(node.source);
    },
    ImportExpression(node) {
      rewrite(node.source);
    },
    TSExternalModuleReference(node) {
      rewrite(node.expression);
    },
    TSImportType(node) {
      rewrite(node.source);
    },
  }).visit(parsed.program);

  return edits.length === 0 ? code : applyEdits(code, edits);
};

/** Points a declaration map's `sources` at the package from where the map ends up. */
const relocateDeclarationMap = (
  content: string,
  staged: string,
  destination: string,
): string => {
  const map = JSON.parse(content) as { sources: string[] };
  map.sources = map.sources.map(source =>
    toDisplayPath(
      relative(dirname(destination), resolve(dirname(staged), source)),
    ),
  );

  return JSON.stringify(map);
};

/**
 * Copies a package's staged declarations into `dist/src`.
 *
 * - Only for modules the package still has, with specifiers rewritten
 *   (`rewriteDeclarationSpecifiers`) and declaration maps pointed back at the
 *   sources.
 * - Only files whose content changed are written, so an app or an editor
 *   watching `dist` sees the declarations that changed and no others.
 * - Declarations whose module is gone are deleted. Everything that is not a
 *   declaration belongs to the JavaScript build and is never touched.
 *
 * `seen` remembers what a watcher already copied, by modification time, so the
 * next call only reads what `tsc` wrote since.
 */
export const syncDeclarations = ({
  aliases,
  root,
  seen,
  staging,
}: {
  aliases: readonly PathAlias[];
  root: string;
  seen?: Map<string, number>;
  staging: string;
}): { removed: number; written: number } => {
  const outDir = join(root, PACKAGE_OUT_DIR);
  const expected = new Set<string>();
  let written = 0;

  for (const source of listPackageEntries(root)) {
    const declaration = source.replace(/\.tsx?$/, ".d.ts");

    for (const fileName of [declaration, `${declaration}.map`]) {
      expected.add(fileName);

      const staged = join(staging, fileName);
      const destination = join(outDir, fileName);
      let modified: number;
      try {
        modified = statSync(staged).mtimeMs;
      } catch {
        // Not emitted, or not yet.
        continue;
      }
      if (seen?.get(fileName) === modified && existsSync(destination)) continue;

      const content = readFileSync(staged, "utf8");
      const next = fileName.endsWith(".map")
        ? relocateDeclarationMap(content, staged, destination)
        : rewriteDeclarationSpecifiers({
            aliases,
            code: content,
            root,
            source,
          });

      if (!sameAsOnDisk(destination, next)) {
        mkdirSync(dirname(destination), { recursive: true });
        writeFileSync(destination, next);
        written += 1;
      }
      seen?.set(fileName, modified);
    }
  }

  const removed = prune(outDir, "src", expected, fileName =>
    DECLARATION_OUTPUT.test(fileName),
  );

  return { removed, written };
};

/** A line of `tsc --listFiles`: the absolute path of one file of the program. */
const LISTED_FILE = /^(?:[A-Za-z]:)?[\\/].*\.(?:[cm]?[jt]sx?|json)$/;

const INSTALLED_DEPENDENCY = /[\\/]node_modules[\\/]/;

/** What one `fs.watch` of `watchDeclarationInputs` covers. */
interface DeclarationWatchTarget {
  /** Non-declaration inputs actually read from another package's dist. */
  distInputs?: Set<string>;
  /** The file names to react to in a folder watched without its subfolders. */
  names: null | Set<string>;
  recursive: boolean;
}

const TSCONFIG_FILE = /^tsconfig(?:\..+)?\.json$/;

/** Unreported filenames must be treated conservatively on some platforms. */
export const isDeclarationInput = (
  target: DeclarationWatchTarget,
  fileName: null | string,
): boolean => {
  if (fileName === null) return true;
  const name = basename(fileName);
  if (TSCONFIG_FILE.test(name)) return true;
  if (target.distInputs) {
    return DECLARATION.test(name) || target.distInputs.has(fileName);
  }

  return target.names === null || target.names.has(name);
};

/**
 * The folders to watch so that a package's declarations are emitted again
 * whenever something they are computed from changes - not only its `src`.
 *
 * `files` is the program `tsc` last compiled. Two kinds of input outside `src`
 * change while a workspace is developed:
 *
 * - The package's own ambient types and config: `global.d.ts`, the generated
 *   `types/api-registry.gen.d.ts`, `tsconfig*.json`.
 * - Declarations of other workspace packages, which their own watchers
 *   rewrite - an inferred export type follows them.
 *
 * Installed dependencies (anything under `node_modules` once symlinks are
 * resolved) only change with an install and are left out. Each remaining file
 * is covered by the top-level folder of its package it lives in, watched
 * recursively, or - for a file directly in a package folder - by that folder
 * alone, filtered by name. The package's own `dist` and `node_modules` are
 * never watched: this watcher writes there.
 */
export const declarationWatchTargets = (
  root: string,
  files: readonly string[],
): Map<string, DeclarationWatchTarget> => {
  const targets = new Map<string, DeclarationWatchTarget>([
    [join(root, "src"), { names: null, recursive: true }],
    [root, { names: new Set<string>(), recursive: false }],
  ]);

  const roots = new Map<string, string>();
  for (const file of files) {
    if (INSTALLED_DEPENDENCY.test(file)) continue;
    const directory = dirname(file);
    const packageRoot =
      roots.get(directory) ?? findPackageRoot(directory) ?? directory;
    roots.set(directory, packageRoot);
    const [top, ...rest] = relative(packageRoot, file).split(sep);
    if (top === undefined || top === ".." || top === "") continue;

    if (rest.length === 0) {
      const target = targets.get(packageRoot) ?? {
        names: new Set<string>(),
        recursive: false,
      };
      target.names?.add(top);
      targets.set(packageRoot, target);
      continue;
    }
    const folder = join(packageRoot, top);
    if (top === PACKAGE_OUT_DIR) {
      if (packageRoot === root) continue;
      // tsdown also writes JS, sourcemaps and assets here. Only follow those
      // if the compiler read them, e.g. a direct import of a JSON file.
      const inputs = targets.get(folder)?.distInputs ?? new Set<string>();
      if (!DECLARATION.test(file)) inputs.add(relative(folder, file));
      targets.set(folder, { distInputs: inputs, names: null, recursive: true });
    } else {
      targets.set(folder, { names: null, recursive: true });
    }
  }

  return targets;
};

/** How long a burst of file changes is given to settle before acting on it. */
const EMIT_SETTLE_MS = 750;
const SYNC_SETTLE_MS = 150;

/**
 * Keeps `dist/src` declarations current while a package is developed.
 *
 * - `emit: false` - `tsc --watch` is already running (started by `vitnode dev`,
 *   which type checks) and writes into the staging folder; this only copies
 *   what it writes.
 * - `emit: true` - nothing type checks, so this runs `tsc --noCheck` itself
 *   after every change to something the declarations are computed from: the
 *   package's sources, its ambient types and tsconfig, and the declarations of
 *   the workspace packages it imports (`declarationWatchTargets`). One run at
 *   a time; a change during a run starts the next one. The compiler is gone
 *   between saves, which is the point: no TypeScript program stays in memory.
 */
export const watchDeclarations = ({
  emit,
  print,
  root: packageRoot,
}: {
  emit: boolean;
  print: (type: "error" | "info", message: string) => void;
  root: string;
}): { close: () => Promise<void> } => {
  const root = realpathSync(packageRoot);
  const staging = declarationsStagingDir(root);
  mkdirSync(staging, { recursive: true });

  // In emit mode, even the first `tsc --showConfig` waits for a slot.
  let aliases = emit ? [] : readPathAliases(root);
  // A tsconfig changed: its `paths` may have, and with them every specifier.
  let configChanged = emit;
  const seen = new Map<string, number>();
  let closed = false;
  let child: ChildProcess | null = null;
  let timer: NodeJS.Timeout | undefined;
  let pending: Promise<void> = Promise.resolve();

  const sync = (startedAt = Date.now()) => {
    try {
      const { removed, written } = syncDeclarations({
        aliases,
        root,
        seen,
        staging,
      });
      if (written + removed > 0) {
        print(
          "info",
          `${plural(written, "declaration")} updated in ${String(Date.now() - startedAt)}ms.`,
        );
      }
    } catch (error) {
      print("error", error instanceof Error ? error.message : String(error));
    }
  };

  const compile = async () =>
    new Promise<void>(done => {
      const startedAt = Date.now();
      if (configChanged) {
        configChanged = false;
        aliases = readPathAliases(root);
        seen.clear();
      }
      const step = declarationsStep({
        check: false,
        listFiles: true,
        staging,
      });
      const files: string[] = [];
      const diagnostics: string[] = [];
      child = spawn(
        process.execPath,
        [resolveBin(root, step.bin.package, step.bin.name), ...step.args],
        { cwd: root, shell: false, stdio: ["ignore", "pipe", "pipe"] },
      );
      // Discard installed dependencies as the compiler lists them. They
      // account for most lines and never need a workspace watcher.
      for (const input of [child.stdout, child.stderr]) {
        if (!input) continue;
        createInterface({ crlfDelay: Infinity, input }).on(
          "line",
          (line: string) => {
            if (!LISTED_FILE.test(line)) diagnostics.push(line);
            else if (!INSTALLED_DEPENDENCY.test(line)) files.push(line);
          },
        );
      }
      child.once("error", error => {
        child = null;
        print("error", error.message);
        done();
      });
      child.once("close", code => {
        child = null;
        if (closed) {
          done();

          return;
        }
        // Without type checking, what is left to report is a file `tsc` cannot
        // parse or cannot describe; the declarations it could write still are.
        if (code !== 0 && diagnostics.length > 0)
          print("error", diagnostics.join("\n").trim());
        sync(startedAt);
        // The program may have gained or lost inputs with this change.
        if (files.length > 0) watchInputs(files);
        done();
      });
    });

  let running = false;
  let dirty = false;
  const run = async () => {
    running = true;
    try {
      await withDeclarationSlot(
        root,
        () => closed,
        async () => {
          // Edits made while waiting are included in this compile. Only an
          // edit after it starts can require a second pass.
          clearTimeout(timer);
          dirty = false;
          await compile();
        },
      );
    } catch (error) {
      print("error", error instanceof Error ? error.message : String(error));

      return;
    } finally {
      running = false;
    }

    // Only the just-finished pass knows whether a save landed during emit.
    // Rejoin the slot queue once, coalescing any further saves while waiting.
    if (dirty && !closed) pending = run();
  };

  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(
      () => {
        if (closed) return;
        if (!emit) sync();
        else if (running) dirty = true;
        else pending = run();
      },
      emit ? EMIT_SETTLE_MS : SYNC_SETTLE_MS,
    );
  };

  const watchers = new Map<string, FSWatcher>();
  const targets = new Map<string, DeclarationWatchTarget>();

  /** Starts and stops watchers so that exactly `next` is watched. */
  const watchTargets = (next: Map<string, DeclarationWatchTarget>) => {
    for (const [directory, watcher] of watchers) {
      if (next.get(directory)?.recursive === targets.get(directory)?.recursive)
        continue;
      watcher.close();
      watchers.delete(directory);
    }
    targets.clear();
    for (const [directory, target] of next) {
      targets.set(directory, target);
      if (watchers.has(directory)) continue;
      try {
        const watcher = watch(
          directory,
          { recursive: target.recursive },
          (_event, fileName) => {
            const current = targets.get(directory);
            if (!current || !isDeclarationInput(current, fileName)) return;
            if (fileName === null || TSCONFIG_FILE.test(basename(fileName)))
              configChanged = true;
            schedule();
          },
        );
        // A folder that goes away - a dependency's `dist` being rebuilt from
        // scratch - is watched again after the next run.
        watcher.once("error", () => {
          watcher.close();
          watchers.delete(directory);
        });
        watchers.set(directory, watcher);
      } catch {
        // Not there yet; the next run tries again.
      }
    }
  };

  const watchInputs = (files: readonly string[]) => {
    if (closed) return;
    watchTargets(declarationWatchTargets(root, files));
  };

  if (emit) {
    watchInputs([]);
    pending = run();
  } else {
    watchTargets(new Map([[staging, { names: null, recursive: true }]]));
    sync();
  }

  return {
    close: async () => {
      closed = true;
      clearTimeout(timer);
      for (const watcher of watchers.values()) watcher.close();
      watchers.clear();
      child?.kill();
      await pending;
    },
  };
};
