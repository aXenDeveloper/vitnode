import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";

import {
  DEPENDENCY_FIELDS,
  LOCAL_PROTOCOLS,
  type Manifest,
} from "../../publish/pack.ts";
import { VerificationError } from "../errors.ts";
import { type Candidate, isVitNodePackage } from "./candidate.ts";
import { LOCKFILES, type PackageManager } from "./package-manager.ts";
import { hashFiles, withExtracted } from "./tarball.ts";

export interface InstalledPackage {
  /** SHA-256 over every path and file hash of the installed copy. */
  digest: string;
  files: number;
  name: string;
  /** Relative to the project. */
  path: string;
  version: string;
}

export interface GeneratedRange {
  /** The kind of dependency, such as `devDependencies`. */
  field: string;
  /** The `package.json`, relative to the project. */
  manifest: string;
  name: string;
  spec: string;
}

/** Build output: Nitro copies parts of packages into its own node_modules. */
const SKIPPED = new Set([".git", ".nitro", ".output", ".turbo", ".vercel"]);
/** Where Bun and pnpm keep the real folders behind their symlinks. */
const STORES = new Set([".bun", ".pnpm"]);

const isInside = (parent: string, path: string): boolean => {
  const from = relative(parent, path);

  return from !== ".." && !from.startsWith(`..${sep}`) && !isAbsolute(from);
};

const isLocal = (spec: string): boolean =>
  LOCAL_PROTOCOLS.some(protocol => spec.startsWith(protocol));

/** Calls `visit` for every folder of the project's own sources. */
const walkSources = async (
  directory: string,
  visit: (directory: string, names: string[]) => Promise<void>,
): Promise<void> => {
  const entries = await readdir(directory, { withFileTypes: true });
  await visit(
    directory,
    entries.map(entry => entry.name),
  );
  for (const entry of entries) {
    if (
      entry.isDirectory() &&
      entry.name !== "node_modules" &&
      !SKIPPED.has(entry.name)
    ) {
      await walkSources(join(directory, entry.name), visit);
    }
  }
};

/** Every VitNode entry below a `node_modules`, before symlinks are followed. */
const findVitNodeEntries = async (
  nodeModules: string,
): Promise<{ name: string; path: string }[]> => {
  if (!existsSync(nodeModules)) return [];
  const found: { name: string; path: string }[] = [];
  const visitPackage = async (name: string, isDirectory: boolean) => {
    const path = join(nodeModules, name);
    if (isVitNodePackage(name)) found.push({ name, path });
    if (isDirectory) {
      found.push(...(await findVitNodeEntries(join(path, "node_modules"))));
    }
  };

  for (const entry of await readdir(nodeModules, { withFileTypes: true })) {
    const path = join(nodeModules, entry.name);
    if (STORES.has(entry.name)) {
      found.push(...(await findVitNodeEntries(join(path, "node_modules"))));
      for (const stored of await readdir(path)) {
        found.push(
          ...(await findVitNodeEntries(join(path, stored, "node_modules"))),
        );
      }
    } else if (entry.name.startsWith("@")) {
      for (const scoped of await readdir(path, { withFileTypes: true })) {
        await visitPackage(
          `${entry.name}/${scoped.name}`,
          scoped.isDirectory(),
        );
      }
    } else if (!entry.name.startsWith(".")) {
      await visitPackage(entry.name, entry.isDirectory());
    }
  }

  return found;
};

/** The entries of a `node_modules`, scoped ones by their whole name. */
const listPackages = async (nodeModules: string): Promise<string[]> => {
  const names: string[] = [];
  for (const name of await readdir(nodeModules).catch(() => [])) {
    if (name.startsWith(".")) continue;
    if (!name.startsWith("@")) names.push(name);
    else {
      const scoped = await readdir(join(nodeModules, name));
      names.push(...scoped.map(entry => `${name}/${entry}`));
    }
  }

  return names;
};

/**
 * Every package folder Node can reach from the project's own `node_modules`.
 * Updating in place with Bun or pnpm keeps the folders of the version before
 * in their store, where nothing links to them any more.
 */
const findLinked = async (roots: readonly string[]): Promise<Set<string>> => {
  const linked = new Set<string>();
  const seen = new Set<string>();
  const queue = roots.flatMap(root => [
    root,
    // What a package in the store falls back to for an undeclared import.
    ...[...STORES].map(store => join(root, store, "node_modules")),
  ]);
  for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
    if (seen.has(next)) continue;
    seen.add(next);
    for (const name of await listPackages(next)) {
      const target = await realpath(join(next, name)).catch(() => null);
      if (target === null || linked.has(target)) continue;
      linked.add(target);
      // Its own dependencies: nested below it, or next to it in the store.
      queue.push(
        join(target, "node_modules"),
        join(target, name.includes("/") ? "../.." : ".."),
      );
    }
  }

  return linked;
};

const differences = (
  expected: Map<string, string>,
  actual: Map<string, string>,
): string[] => [
  ...[...expected].flatMap(([path, hash]) =>
    !actual.has(path)
      ? [`missing ${path}`]
      : actual.get(path) === hash
        ? []
        : [`changed ${path}`],
  ),
  ...[...actual.keys()]
    .filter(path => !expected.has(path))
    .map(path => `extra ${path}`),
];

/**
 * Proves which build is installed: every VitNode package in the project is a
 * real folder inside it, and holds the candidate tarball's files byte for
 * byte. A version cannot show that, because npm may have another build of it.
 *
 * `expected` names the packages the project should end up with, transitive
 * ones included. Any other VitNode package fails, so an unrequested plugin
 * does too.
 */
export const verifyInstalledTree = async ({
  candidate,
  checkoutRoot,
  directory,
  expected,
  linkedOnly = false,
  projectRoot,
  temporary,
}: {
  candidate: Candidate;
  checkoutRoot: string;
  /** Holds the candidate's tarballs. */
  directory: string;
  expected: readonly string[];
  /** Leave out store folders nothing links to: a project updated in place. */
  linkedOnly?: boolean;
  projectRoot: string;
  temporary: string;
}): Promise<InstalledPackage[]> => {
  const project = await realpath(projectRoot);
  const checkout = await realpath(checkoutRoot);

  // Node resolves upwards, so a package above the project would hide a gap.
  for (let parent = dirname(project); ; parent = dirname(parent)) {
    if (existsSync(join(parent, "node_modules", "@vitnode"))) {
      throw new VerificationError(
        "package-in-checkout",
        `${parent} has its own @vitnode packages, which the project would fall back to.`,
      );
    }
    if (parent === dirname(parent)) break;
  }

  const entries: { name: string; path: string }[] = [];
  const roots: string[] = [];
  await walkSources(project, async (folder, names) => {
    if (names.includes("node_modules")) {
      roots.push(join(folder, "node_modules"));
      entries.push(...(await findVitNodeEntries(join(folder, "node_modules"))));
    }
  });

  const linked = linkedOnly ? await findLinked(roots) : null;
  const installed = new Map<string, string>();
  for (const { name, path } of entries) {
    const target = await realpath(path).catch(() => {
      throw new VerificationError(
        "package-missing",
        `${name} is a dangling link at ${relative(project, path)}.`,
      );
    });
    if (!isInside(project, target)) {
      throw new VerificationError(
        "package-in-checkout",
        isInside(checkout, target)
          ? `${name} is a link into this repository, not an installed package.`
          : `${name} is installed outside the project.`,
        [`${relative(project, path)} -> ${target}`],
      );
    }
    // A link to a workspace of the generated project, such as its own plugin.
    if (!target.split(sep).includes("node_modules")) continue;
    if (linked !== null && !linked.has(target)) continue;
    installed.set(target, name);
  }

  const names = new Set(installed.values());
  const missing = expected.filter(name => !names.has(name));
  if (missing.length > 0) {
    throw new VerificationError(
      "package-missing",
      `Not installed: ${missing.join(", ")}.`,
    );
  }
  const unexpected = [...names].filter(name => !expected.includes(name));
  if (unexpected.length > 0) {
    throw new VerificationError(
      "package-unexpected",
      `Installed without being requested: ${unexpected.join(", ")}.`,
    );
  }

  const results: InstalledPackage[] = [];
  const substituted: string[] = [];
  for (const name of [...names].sort()) {
    const entry = candidate.packages.find(item => item.name === name);
    if (entry === undefined) {
      throw new VerificationError(
        "package-unexpected",
        `${name} is installed but not in the candidate.`,
      );
    }
    const wanted = await withExtracted(
      join(directory, entry.filename),
      temporary,
      hashFiles,
    );
    for (const [target, installedName] of installed) {
      if (installedName !== name) continue;
      const actual = await hashFiles(target);
      const path = relative(project, target);
      const different = differences(wanted, actual);
      if (different.length > 0) {
        substituted.push(
          `${name} at ${path}: ${different.length} files differ`,
          ...different.slice(0, 5).map(line => `  ${line}`),
        );
        continue;
      }
      const digest = createHash("sha256");
      for (const file of [...actual.keys()].sort()) {
        digest.update(`${file}\0${actual.get(file)}\n`);
      }
      results.push({
        digest: digest.digest("hex"),
        files: actual.size,
        name,
        path,
        version: entry.version,
      });
    }
  }
  if (substituted.length > 0) {
    throw new VerificationError(
      "package-substituted",
      "Installed packages are not the candidate's.",
      substituted,
    );
  }

  return results;
};

/** Every VitNode package a lockfile pins, as `[name, spec, integrity]`. */
const LOCK_READERS: Record<
  PackageManager,
  (text: string) => { integrity?: string; name: string; spec: string }[]
> = {
  bun: text => {
    // JSON but for trailing commas. Entries are `[id, registry, metadata,
    // integrity]`, shorter for a workspace.
    const { packages = {} } = JSON.parse(
      text.replace(/,(\s*[}\]])/g, "$1"),
    ) as { packages?: Record<string, unknown[]> };

    return Object.values(packages).map(entry => {
      const id = String(entry[0]);
      const at = id.lastIndexOf("@", id.search(/@[^@/]*:/) + 1 || undefined);

      return {
        integrity: String(entry.at(-1)),
        name: id.slice(0, at),
        spec: id.slice(at + 1),
      };
    });
  },
  npm: text => {
    const { packages = {} } = JSON.parse(text) as {
      packages?: Record<
        string,
        { integrity?: string; link?: boolean; resolved?: string }
      >;
    };

    return Object.entries(packages).flatMap(([path, entry]) => {
      const name = path.split("node_modules/").at(-1) ?? "";
      if (!path.includes("node_modules/") || entry.link) return [];

      return [{ integrity: entry.integrity, name, spec: entry.resolved ?? "" }];
    });
  },
  // The `packages` section only: `'@scope/name@1.2.3':` and the line below it.
  pnpm: text =>
    [
      ...text.matchAll(
        /^ {2}'?((?:@[^/'\s]+\/)?[^@'\s]+)@([^':\s]+)'?:\n {4}resolution: \{([^}]*)\}/gm,
      ),
    ].map(([, name, spec, resolution]) => ({
      integrity: /integrity: ([^,\s]+)/.exec(resolution)?.[1],
      name,
      spec,
    })),
};

/**
 * Checks that the lockfile pins each expected package to the candidate's
 * hash, so a later frozen install brings back the same bytes.
 */
export const verifyLockfile = async ({
  candidate,
  expected,
  manager,
  projectRoot,
}: {
  candidate: Candidate;
  expected: readonly string[];
  manager: PackageManager;
  projectRoot: string;
}): Promise<{ digest: string; file: string }> => {
  const file = LOCKFILES[manager];
  const text = await readFile(join(projectRoot, file), "utf8").catch(() => {
    throw new VerificationError(
      "install-failed",
      `The install left no ${file}.`,
    );
  });

  const problems: string[] = [];
  const locked = new Set<string>();
  for (const { integrity, name, spec } of LOCK_READERS[manager](text)) {
    if (!isVitNodePackage(name)) continue;
    locked.add(name);
    const wanted = candidate.packages.find(item => item.name === name);
    if (isLocal(spec)) problems.push(`${name} is "${spec}"`);
    else if (integrity !== wanted?.integrity) {
      problems.push(`${name} is pinned to ${integrity ?? "nothing"}`);
    }
  }
  if (problems.length > 0) {
    throw new VerificationError(
      "package-substituted",
      `${file} does not pin the candidate.`,
      problems,
    );
  }
  const missing = expected.filter(name => !locked.has(name));
  if (missing.length > 0) {
    throw new VerificationError(
      "package-missing",
      `${file} has no entry for ${missing.join(", ")}.`,
    );
  }

  return { digest: createHash("sha256").update(text).digest("hex"), file };
};

/**
 * Checks the ranges the scaffold wrote, before anything resolves them: every
 * VitNode dependency accepts the candidate's version, and nothing points at a
 * workspace the generated project does not have.
 *
 * `reported` holds wrong ranges the product is known to write, as
 * `<package.json> <field>.<name>`. They come back like the others, for the
 * caller to report.
 */
export const verifyGeneratedRanges = async (
  projectRoot: string,
  candidate: Candidate,
  reported: readonly string[] = [],
): Promise<GeneratedRange[]> => {
  const manifests: { manifest: Manifest; path: string }[] = [];
  await walkSources(projectRoot, async (folder, names) => {
    if (!names.includes("package.json")) return;
    const path = join(folder, "package.json");
    manifests.push({
      manifest: JSON.parse(await readFile(path, "utf8")) as Manifest,
      path: relative(projectRoot, path),
    });
  });

  const workspaces = new Set(manifests.map(({ manifest }) => manifest.name));
  const { version } = candidate.target;
  const accepted = [version, `^${version}`, `~${version}`];
  const ranges: GeneratedRange[] = [];
  const problems: string[] = [];
  for (const { manifest, path } of manifests) {
    for (const field of DEPENDENCY_FIELDS) {
      for (const [name, spec] of Object.entries(manifest[field] ?? {})) {
        if (workspaces.has(name)) continue;
        if (isLocal(spec)) {
          problems.push(`${path} ${field}.${name} is "${spec}", unresolved`);
        } else if (isVitNodePackage(name)) {
          ranges.push({ field, manifest: path, name, spec });
          if (
            !accepted.includes(spec) &&
            !reported.includes(`${path} ${field}.${name}`)
          ) {
            problems.push(
              `${path} ${field}.${name} is "${spec}", the candidate is ${version}`,
            );
          }
        }
      }
    }
  }
  if (ranges.length === 0) {
    problems.push("No generated package.json depends on VitNode.");
  }
  if (problems.length > 0) {
    throw new VerificationError(
      "scaffold-mismatch",
      "The generated dependencies are wrong.",
      problems,
    );
  }

  return ranges;
};
