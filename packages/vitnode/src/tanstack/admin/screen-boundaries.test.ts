import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = resolve(here, "../../..");
const srcRoot = resolve(here, "../..");

/** Modules a browser cannot load: the explicit server fetcher and its barrel. */
const SERVER_ONLY_MODULES = ["@/lib/fetcher"];

const ALLOWED_PREFIX = "@tanstack/react-start/server-only";

const isForbidden = (specifier: string): boolean => {
  if (specifier.startsWith(ALLOWED_PREFIX)) return false;

  return SERVER_ONLY_MODULES.includes(specifier);
};

/** The specifier a `from "..."` resolves to, or `null` when it leaves the package. */
const resolveSpecifier = (specifier: string, from: string): null | string => {
  let base: string;

  if (specifier.startsWith("@/")) base = join(srcRoot, specifier.slice(2));
  else if (specifier.startsWith(".")) base = resolve(dirname(from), specifier);
  else return null;

  for (const suffix of [".ts", ".tsx", "/index.ts", "/index.tsx"]) {
    const candidate = base + suffix;
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }

  return existsSync(base) && statSync(base).isFile() ? base : null;
};

/**
 * Every specifier a file imports at runtime. `import type` statements are
 * stripped first: they are erased at compile time.
 */
const runtimeImports = (path: string): string[] => {
  const source = readFileSync(path, "utf8").replace(
    /(?:^|\n)\s*(?:import|export)\s+type\s[\s\S]*?\sfrom\s*["'][^"']+["']/g,
    "\n",
  );

  return [
    ...source.matchAll(
      /(?:^|[^\w$.])from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']|(?:^|[\n;}])\s*import\s*["']([^"']+)["']/g,
    ),
  ]
    .map(match => match[1] ?? match[2] ?? match[3])
    .filter((specifier): specifier is string => Boolean(specifier));
};

/**
 * The whole import path from `entry` to something a browser cannot load, or
 * `null`.
 */
const forbiddenChain = (entry: string): null | string[] => {
  const seen = new Set<string>();
  const queue: { path: string; trail: string[] }[] = [
    { path: entry, trail: [relative(packageRoot, entry)] },
  ];

  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const { path, trail } = next;
    if (seen.has(path)) continue;
    seen.add(path);

    for (const specifier of runtimeImports(path)) {
      if (isForbidden(specifier)) return [...trail, specifier];

      const imported = resolveSpecifier(specifier, path);
      if (imported) {
        queue.push({
          path: imported,
          trail: [...trail, relative(packageRoot, imported)],
        });
      }
    }
  }

  return null;
};

/** Every `tanstack/admin/<name>` directory - one per migrated AdminCP screen. */
const allScreens = readdirSync(here)
  .filter(name => statSync(join(here, name)).isDirectory())
  .filter(name => existsSync(join(here, name, "index.ts")))
  .sort((a, b) => a.localeCompare(b));

/**
 * Every screen, with no opt-out list: a new screen is guarded before anybody
 * remembers this file. If one cannot be clean yet, leave this failing rather
 * than adding an exception.
 */
const screens = allScreens;

describe("this test is looking at the right tree", () => {
  it("finds every screen", () => {
    // The control: a scan that found no screens would pass every assertion
    // below. A floor, so adding a screen does not require editing this test.
    expect(screens.length).toBeGreaterThanOrEqual(10);
    expect(screens).toContain("cron");
    expect(screens).toContain("roles");
    expect(screens).toContain("users");
  });

  it("guards every screen that exists, with no exceptions", () => {
    // If the two ever diverge, an opt-out has been reintroduced.
    expect(screens).toEqual(allScreens);
  });

  it("recognises the import it exists to forbid", () => {
    expect(isForbidden("@/lib/fetcher")).toBe(true);
  });

  it("allows the Start marker a screen's server module needs", () => {
    expect(isForbidden("@tanstack/react-start/server-only")).toBe(false);
    expect(isForbidden("@/lib/fetcher-client")).toBe(false);
    // The browser fetcher is built out of these.
    expect(isForbidden("@/lib/fetcher/rate-limit")).toBe(false);
    expect(isForbidden("@/lib/fetcher/core")).toBe(false);
  });
});

describe("an AdminCP screen reaches nothing server-only", () => {
  it.each(screens)("%s", screen => {
    const chain = forbiddenChain(join(here, screen, "index.ts"));

    expect(chain, chain ? `chain: ${chain.join(" -> ")}` : undefined).toBe(
      null,
    );
  });
});

describe("the shell barrel reaches nothing server-only either", () => {
  it("imports no server-only module, directly or transitively", () => {
    // Every admin page loads this one, so it is the widest surface of the same
    // rule.
    const chain = forbiddenChain(join(here, "index.ts"));

    expect(chain, chain ? `chain: ${chain.join(" -> ")}` : undefined).toBe(
      null,
    );
  });
});
