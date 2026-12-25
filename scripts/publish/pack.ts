/**
 * Packs and checks a release's tarballs. Nothing here publishes, asks npm or
 * runs on import, so `scripts/verification` packs with the exact code a
 * release uses. `publish-packages.ts` is the only file that talks to npm.
 */
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";

export interface Manifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  name: string;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  private?: boolean;
  version: string;
  workspaces?: string[];
}

export interface WorkspacePackage {
  dir: string;
  manifest: Manifest;
}

/** Whether npm already has `name@version`. */
export type IsOnNpm = (name: string, version: string) => boolean;

export interface Release {
  /** Dependencies first, the scaffold last. */
  order: string[];
  packages: Map<string, WorkspacePackage>;
  root: string;
  version: string;
}

export interface PackedPackage {
  name: string;
  tarball: string;
}

const LICENSE_FILE = "LICENSE.md";
export const DEPENDENCY_FIELDS = [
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
export const LOCAL_PROTOCOLS = [
  "workspace:",
  "catalog:",
  "link:",
  "file:",
  "portal:",
];
export const readJson = <T>(path: string): T =>
  JSON.parse(readFileSync(path, "utf8")) as T;

/** Throws `message`. Typed `never`, so it narrows like a `throw`. */
export const fail = (message: string): never => {
  throw new Error(message);
};

const workspacePackages = (root: string): Map<string, WorkspacePackage> => {
  const { workspaces = [] } = readJson<Manifest>(join(root, "package.json"));
  const packages = new Map<string, WorkspacePackage>();

  for (const glob of workspaces) {
    const base = join(root, glob.replace(/\/\*$/, ""));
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

/**
 * `bun pm pack` in the package's folder. The repository's license is copied
 * in for the pack and removed afterwards, the way pnpm added it.
 */
const pack = (
  pkg: WorkspacePackage,
  { destination, root }: { destination: string; root: string },
): string => {
  const hasLicense = readdirSync(pkg.dir).some(file =>
    /^licen[cs]e/i.test(file),
  );
  const borrowedLicense = join(pkg.dir, LICENSE_FILE);
  if (!hasLicense) copyFileSync(join(root, LICENSE_FILE), borrowedLicense);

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
  isOnNpm,
  packages,
  releaseNames,
  tarball,
  version,
}: {
  expectedName: string;
  isOnNpm: IsOnNpm;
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

/**
 * Resolves the requested packages to one version and a publish order.
 * `checkVersion` may refuse that version before anything else is compared.
 */
export const resolveRelease = ({
  checkVersion,
  requested,
  root,
  scaffold,
}: {
  checkVersion?: (version: string) => void;
  requested: string[];
  root: string;
  scaffold: string;
}): Release => {
  if (requested.length === 0) fail("PUBLISHED_PACKAGES is empty.");

  const packages = workspacePackages(root);
  const missing = requested.filter(name => !packages.has(name));
  if (missing.length > 0) {
    fail(`Not in this workspace: ${missing.join(", ")}.`);
  }

  // The bump script versions every workspace from the scaffold's version.
  const version = packages.get(scaffold || requested[0])!.manifest.version;
  checkVersion?.(version);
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

  return { order, packages, root, version };
};

/** Packs every package of `release` and checks each tarball it wrote. */
export const packRelease = (
  { order, packages, root, version }: Release,
  { destination, isOnNpm }: { destination: string; isOnNpm: IsOnNpm },
): { packed: PackedPackage[]; problems: string[] } => {
  const packed: PackedPackage[] = [];
  const problems: string[] = [];
  for (const name of order) {
    const tarball = pack(packages.get(name)!, { destination, root });
    const found = checkTarball({
      expectedName: name,
      isOnNpm,
      packages,
      releaseNames: order,
      tarball,
      version,
    });
    problems.push(...found.map(problem => `${name}: ${problem}`));
    packed.push({ name, tarball });
  }

  return { packed, problems };
};
