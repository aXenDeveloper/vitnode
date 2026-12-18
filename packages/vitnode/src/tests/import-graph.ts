import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";

/** `packages/vitnode/src`, which `@/` resolves against. */
export const SRC_ROOT = resolve(
  dirname(new URL(import.meta.url).pathname),
  "..",
);

/**
 * `packages/api/src`. Core's bundles include what it imports from
 * `@vitnode/api`, so the graph follows those imports into the workspace
 * sources instead of stopping at them as if they were a third-party package.
 */
export const API_SRC_ROOT = resolve(SRC_ROOT, "..", "..", "api", "src");

const API_PACKAGE_PREFIX = "@vitnode/api/";

/** The root `@/` means in `from`: the API's own sources use their own. */
const aliasRootOf = (from: string, srcRoot: string): string =>
  from.startsWith(`${API_SRC_ROOT}${sep}`) ? API_SRC_ROOT : srcRoot;

const CANDIDATE_SUFFIXES = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

export const resolveSpecifier = (
  specifier: string,
  from: string,
  srcRoot: string = SRC_ROOT,
): null | string => {
  let base: string;

  if (specifier.startsWith("@/")) {
    base = join(aliasRootOf(from, srcRoot), specifier.slice(2));
  } else if (specifier.startsWith(API_PACKAGE_PREFIX)) {
    base = join(API_SRC_ROOT, specifier.slice(API_PACKAGE_PREFIX.length));
  } else if (specifier.startsWith("."))
    base = resolve(dirname(from), specifier);
  else return null;

  for (const suffix of CANDIDATE_SUFFIXES) {
    const candidate = base + suffix;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }

  return null;
};

export const stripComments = (source: string): string => {
  let out = "";
  let at = 0;

  const opensRegex = (): boolean => {
    for (let back = out.length - 1; back >= 0; back -= 1) {
      const previous = out[back];
      if (/\s/.test(previous)) continue;

      return !/[\w$)\]"'`]/.test(previous);
    }

    return true;
  };

  while (at < source.length) {
    const char = source[at];
    const next = source[at + 1];

    if (char === "/" && next === "/") {
      while (at < source.length && source[at] !== "\n") at += 1;
      continue;
    }

    if (char === "/" && next === "*") {
      at += 2;
      while (
        at < source.length &&
        !(source[at] === "*" && source[at + 1] === "/")
      ) {
        // Newlines are kept so line numbers in a failure message stay honest.
        if (source[at] === "\n") out += "\n";
        at += 1;
      }
      at += 2;
      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      const quote = char;
      out += char;
      at += 1;
      while (at < source.length && source[at] !== quote) {
        if (source[at] === "\\") {
          out += source[at] + (source[at + 1] ?? "");
          at += 2;
          continue;
        }
        out += source[at];
        at += 1;
      }
      out += quote;
      at += 1;
      continue;
    }

    if (char === "/" && opensRegex()) {
      // Consumed but not emitted: a regex body may hold quotes, and emitting
      // them would reopen the exact confusion this branch exists to prevent.
      // Nothing in a regex is ever an import specifier.
      at += 1;
      let inClass = false;
      while (at < source.length) {
        const inner = source[at];
        if (inner === "\\") {
          at += 2;
          continue;
        }
        if (inner === "[") inClass = true;
        else if (inner === "]") inClass = false;
        else if (inner === "/" && !inClass) break;
        else if (inner === "\n") break; // Unterminated: not a regex after all.
        at += 1;
      }
      at += 1;
      continue;
    }

    out += char;
    at += 1;
  }

  return out;
};

export const runtimeImports = (
  path: string,
  { dynamic = true }: { dynamic?: boolean } = {},
): string[] => {
  // Keep the asset in the graph, but never scan binary data for JS imports.
  if (/\.(?:avif|gif|jpe?g|mp4|png|webm|webp|woff2?)$/i.test(path)) return [];

  const source = stripComments(readFileSync(path, "utf8")).replace(
    /(^|[\n;])\s*import\s+type\s[\s\S]*?from\s*["'][^"']+["']/g,
    "$1",
  );

  return [
    ...source.matchAll(
      /(?:^|[^\w$.])from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']|(?:^|[\n;}])\s*import\s*["']([^"']+)["']|require\s*\(\s*["']([^"']+)["']/g,
    ),
  ]
    .filter(match => dynamic || match[2] === undefined)
    .map(match => match[1] ?? match[2] ?? match[3] ?? match[4])
    .filter((specifier): specifier is string => Boolean(specifier));
};

export const reachedFiles = (
  entry: string,
  {
    dynamic = true,
    srcRoot = SRC_ROOT,
  }: { dynamic?: boolean; srcRoot?: string } = {},
): string[] => {
  const seen = new Set<string>();

  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);

    for (const specifier of runtimeImports(file, { dynamic })) {
      const target = resolveSpecifier(specifier, file, srcRoot);
      if (target) walk(target);
    }
  };

  walk(entry);

  return [...seen].map(file => relative(srcRoot, file)).sort();
};

export interface ImportGraphOptions {
  dynamic?: boolean;
}

export const externalGraph = (
  entry: string,
  srcRoot: string = SRC_ROOT,
  { dynamic = true }: ImportGraphOptions = {},
): Map<string, string[]> => {
  const found = new Map<string, string[]>();
  const parents = new Map<string, string>();
  const seen = new Set<string>();

  const chain = (file: string): string => {
    const parts: string[] = [];
    const walked = new Set<string>();

    for (let at: string | undefined = file; at && !walked.has(at);) {
      walked.add(at);
      parts.unshift(relative(srcRoot, at));
      at = parents.get(at);
    }

    return parts.join(" -> ");
  };

  const walk = (file: string) => {
    if (seen.has(file)) return;
    seen.add(file);

    for (const specifier of runtimeImports(file, { dynamic })) {
      const target = resolveSpecifier(specifier, file, srcRoot);

      if (target) {
        if (!parents.has(target)) parents.set(target, file);
        walk(target);
        continue;
      }

      found.set(specifier, [...(found.get(specifier) ?? []), chain(file)]);
    }
  };

  walk(entry);

  return found;
};

/** Every external specifier an entry can reach, without the chains. */
export const reachedSpecifiers = (
  entry: string,
  srcRoot: string = SRC_ROOT,
  options: ImportGraphOptions = {},
): string[] => [...externalGraph(entry, srcRoot, options).keys()];

/** A package and its subpaths, so `hono` matches `hono/cors` but not `honox`. */
const matches = (specifier: string, forbidden: string): boolean =>
  specifier === forbidden || specifier.startsWith(`${forbidden}/`);

/**
 * Every forbidden specifier an entry reaches, as `"<specifier> in <chain>"`.
 *
 * Sorted so a failure diff is stable, and formatted so the message names both
 * what was reached and the path that reached it.
 */
export const offenders = (
  entry: string,
  forbidden: string[],
  srcRoot: string = SRC_ROOT,
  options: ImportGraphOptions = {},
): string[] =>
  [...externalGraph(entry, srcRoot, options)]
    .filter(([specifier]) => forbidden.some(one => matches(specifier, one)))
    .flatMap(([specifier, chains]) => chains.map(at => `${specifier} in ${at}`))
    .sort();
