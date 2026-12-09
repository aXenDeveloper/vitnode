/**
 * Packs the release's packages with Bun, checks every tarball, then publishes
 * them to npm.
 *
 *   tsx scripts/publish/publish-packages.ts --tag canary [--dry-run]
 *
 * Reads `PUBLISHED_PACKAGES` (space-separated names) and `SCAFFOLD_PACKAGE`
 * (published last) from the environment, like the release workflow sets them.
 *
 * Why not `bun publish` or `npm publish` straight from the folders:
 * - `npm publish` ships `workspace:*` as it is, and nobody can install that.
 * - `bun pm pack` rewrites `workspace:*` to the version, as pnpm did, but it
 *   does not add the repository's `LICENSE.md` to a package that has none,
 *   which pnpm did.
 * - `bun publish` has no npm provenance.
 *
 * So: Bun packs, this script checks what is inside each tarball, and npm
 * publishes the checked tarball. Every package is packed and checked before
 * the first one is published, so a bad manifest stops the release before
 * anything reaches npm. A version already on npm is skipped, so a failed
 * release can be run again in `publish` mode.
 */
import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

interface Manifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  name: string;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  private?: boolean;
  version: string;
  workspaces?: string[];
}

interface WorkspacePackage {
  dir: string;
  manifest: Manifest;
}

interface Packed {
  name: string;
  onNpm: boolean;
  tarball: string;
}

const ROOT = process.cwd();
const LICENSE_FILE = "LICENSE.md";
const DEPENDENCY_FIELDS = [
  "dependencies",
  "peerDependencies",
  "optionalDependencies",
  "devDependencies",
] as const;
/** What a consumer installs: a dev dependency never reaches them. */
const RUNTIME_FIELDS = [
  "dependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;
/** Specifiers that only mean something inside this repository. */
const LOCAL_PROTOCOLS = ["workspace:", "catalog:", "link:", "file:", "portal:"];
/** The dist-tag a release goes out under, and the versions it accepts. */
const TAGS: Record<string, (version: string) => boolean> = {
  canary: version => version.includes("-canary."),
  rc: version => version.includes("-rc."),
  latest: version => !version.includes("-"),
};

const readJson = <T>(path: string): T =>
  JSON.parse(readFileSync(path, "utf8")) as T;

const fail = (message: string): never => {
  throw new Error(message);
};

const workspacePackages = (): Map<string, WorkspacePackage> => {
  const { workspaces = [] } = readJson<Manifest>(join(ROOT, "package.json"));
  const packages = new Map<string, WorkspacePackage>();

  for (const glob of workspaces) {
    const base = join(ROOT, glob.replace(/\/\*$/, ""));
    const dirs = glob.endsWith("/*")
      ? readdirSync(base, { withFileTypes: true })
          .filter(entry => entry.isDirectory())
          .map(entry => join(base, entry.name))
      : [base];

    for (const dir of dirs) {
      const path = join(dir, "package.json");
      if (!existsSync(path)) continue;
      const manifest = readJson<Manifest>(path);
      packages.set(manifest.name, { dir, manifest });
    }
  }

  return packages;
};

/** Dependencies first, so `@vitnode/api` is on npm before `@vitnode/core`. */
const dependencyOrder = (
  names: string[],
  packages: Map<string, WorkspacePackage>,
): string[] => {
  const ordered: string[] = [];
  const visiting = new Set<string>();

  const visit = (name: string) => {
    if (ordered.includes(name)) return;
    if (visiting.has(name)) fail(`Dependency cycle through ${name}.`);
    visiting.add(name);

    const { manifest } = packages.get(name)!;
    for (const field of DEPENDENCY_FIELDS) {
      for (const dependency of Object.keys(manifest[field] ?? {})) {
        if (dependency !== name && names.includes(dependency)) {
          visit(dependency);
        }
      }
    }

    visiting.delete(name);
    ordered.push(name);
  };

  names.forEach(visit);

  return ordered;
};

/** Whether npm already has `name@version`. Any answer but yes or 404 throws. */
const isOnNpm = (name: string, version: string): boolean => {
  const result = spawnSync(
    "npm",
    ["view", `${name}@${version}`, "version", "--json"],
    { encoding: "utf8" },
  );
  if (result.status === 0) return result.stdout.trim() !== "";
  if (/E404|404 Not Found/.test(result.stderr)) return false;

  return fail(
    `npm view ${name}@${version} failed:\n${result.stderr || result.stdout}`,
  );
};

/**
 * `bun pm pack` in the package's folder. The repository's license is copied
 * in for the pack and removed afterwards, the way pnpm added it.
 */
const pack = (pkg: WorkspacePackage, destination: string): string => {
  const hasLicense = readdirSync(pkg.dir).some(file =>
    /^licen[cs]e/i.test(file),
  );
  const borrowedLicense = join(pkg.dir, LICENSE_FILE);
  if (!hasLicense) copyFileSync(join(ROOT, LICENSE_FILE), borrowedLicense);

  try {
    const output = execFileSync(
      "bun",
      ["pm", "pack", "--destination", destination, "--quiet"],
      { cwd: pkg.dir, encoding: "utf8" },
    );
    const tarball = output.trim().split(/\r?\n/).at(-1) ?? "";
    if (!existsSync(tarball)) {
      fail(`bun pm pack did not report a tarball for ${pkg.manifest.name}.`);
    }

    return tarball;
  } finally {
    if (!hasLicense) rmSync(borrowedLicense);
  }
};

/** Every problem with a tarball's `package.json`, as readable lines. */
const checkTarball = ({
  expectedName,
  packages,
  releaseNames,
  tarball,
  version,
}: {
  expectedName: string;
  packages: Map<string, WorkspacePackage>;
  releaseNames: string[];
  tarball: string;
  version: string;
}): string[] => {
  const problems: string[] = [];
  const files = execFileSync("tar", ["-tzf", tarball], { encoding: "utf8" })
    .split(/\r?\n/)
    .filter(Boolean);
  const manifest = JSON.parse(
    execFileSync("tar", ["-xOzf", tarball, "package/package.json"], {
      encoding: "utf8",
    }),
  ) as Manifest;

  if (manifest.name !== expectedName) {
    problems.push(`name is ${manifest.name}, expected ${expectedName}`);
  }
  if (manifest.version !== version) {
    problems.push(`version is ${manifest.version}, expected ${version}`);
  }
  if (manifest.private) problems.push("is marked private");
  if (!files.some(file => /^package\/licen[cs]e/i.test(file))) {
    problems.push("has no license file");
  }

  for (const field of DEPENDENCY_FIELDS) {
    for (const [dependency, spec] of Object.entries(manifest[field] ?? {})) {
      if (LOCAL_PROTOCOLS.some(protocol => spec.startsWith(protocol))) {
        problems.push(`${field}.${dependency} is "${spec}", unresolved`);
        continue;
      }

      const local = packages.get(dependency);
      if (!local) continue;

      // A workspace dependency must point at the version in the repository
      // now - not one a stale lockfile remembered.
      const current = local.manifest.version;
      if (![current, `^${current}`, `~${current}`].includes(spec)) {
        problems.push(
          `${field}.${dependency} is "${spec}", but the workspace has ${current}`,
        );
      }

      // What a consumer installs has to exist on npm once this release is out.
      if (
        (RUNTIME_FIELDS as readonly string[]).includes(field) &&
        !releaseNames.includes(dependency) &&
        !isOnNpm(dependency, current)
      ) {
        problems.push(
          `${field}.${dependency}@${current} is not in this release and not on npm`,
        );
      }
    }
  }

  return problems;
};

const main = () => {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean", default: false },
      tag: { type: "string" },
    },
  });
  const tag = values.tag ?? "";
  const dryRun = values["dry-run"];
  if (!(tag in TAGS)) {
    fail(`--tag must be one of ${Object.keys(TAGS).join(", ")}, got "${tag}".`);
  }

  const scaffold = process.env.SCAFFOLD_PACKAGE ?? "";
  const requested = (process.env.PUBLISHED_PACKAGES ?? "")
    .split(/\s+/)
    .filter(Boolean);
  if (requested.length === 0) fail("PUBLISHED_PACKAGES is empty.");

  const packages = workspacePackages();
  const missing = requested.filter(name => !packages.has(name));
  if (missing.length > 0) {
    fail(`Not in this workspace: ${missing.join(", ")}.`);
  }

  // The bump script versions every workspace from the scaffold's version.
  const version = packages.get(scaffold || requested[0])!.manifest.version;
  if (!TAGS[tag](version)) {
    fail(`Version ${version} does not belong under the "${tag}" tag.`);
  }
  const offVersion = requested.filter(
    name => packages.get(name)!.manifest.version !== version,
  );
  if (offVersion.length > 0) {
    fail(
      `Not at ${version}: ${offVersion
        .map(name => `${name}@${packages.get(name)!.manifest.version}`)
        .join(", ")}.`,
    );
  }

  const order = [
    ...dependencyOrder(
      requested.filter(name => name !== scaffold),
      packages,
    ),
    ...(requested.includes(scaffold) ? [scaffold] : []),
  ];

  const destination = mkdtempSync(join(tmpdir(), "vitnode-publish-"));
  console.log(
    `Packing ${order.length} packages at ${version} into ${destination}`,
  );

  const packed: Packed[] = [];
  const problems: string[] = [];
  for (const name of order) {
    const tarball = pack(packages.get(name)!, destination);
    const found = checkTarball({
      expectedName: name,
      packages,
      releaseNames: requested,
      tarball,
      version,
    });
    problems.push(...found.map(problem => `${name}: ${problem}`));
    packed.push({ name, onNpm: isOnNpm(name, version), tarball });
  }

  if (problems.length > 0) {
    fail(
      `Nothing was published. Fix these first:\n${problems
        .map(problem => `  - ${problem}`)
        .join("\n")}`,
    );
  }

  for (const { name, onNpm } of packed) {
    console.log(
      `  ✔ ${name}@${version} ${onNpm ? "(already on npm, skipped)" : ""}`,
    );
  }

  if (dryRun) {
    console.log(
      `Dry run: nothing published. The checked tarballs are in ${destination}`,
    );
    return;
  }

  for (const { name, onNpm, tarball } of packed) {
    if (onNpm) continue;
    console.log(`Publishing ${name}@${version} under "${tag}"...`);
    const result = spawnSync(
      "npm",
      ["publish", tarball, "--tag", tag, "--access", "public"],
      { stdio: "inherit" },
    );
    if (result.status !== 0) {
      fail(
        `npm publish failed for ${name}. Packages after it in the order were not published; run the workflow again in publish mode.`,
      );
    }
  }

  rmSync(destination, { recursive: true, force: true });
  console.log(`✔ Published ${version} under "${tag}".`);
};

try {
  main();
} catch (error) {
  console.error(`❌ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
