import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import type { TarballManifest } from "./tarball.ts";

import { outdatedApiTemplates } from "../../bump-version/files/file-copy-manager.ts";
import { packRelease, resolveRelease } from "../../publish/pack.ts";
import { VerificationError } from "../errors.ts";
import {
  integrityOf,
  listTarball,
  readTarballManifest,
  shasumOf,
} from "./tarball.ts";

export interface CandidatePackage {
  filename: string;
  /** `sha512-<base64>`, as npm and lockfiles write it. */
  integrity: string;
  name: string;
  shasum: string;
  size: number;
  version: string;
}

/** The exact packages one verification run installs: `candidate.json`. */
export interface Candidate {
  createdAt: string;
  formatVersion: 1;
  /** In publish order, the scaffold last. */
  packages: CandidatePackage[];
  runId: string;
  source: { dirty: boolean; sha: string };
  target: { scaffold: string; version: string };
  toolchain: { arch: string; bun: string; node: string; platform: string };
  /** Defects that do not stop an install, such as an export without a file. */
  warnings: string[];
}

export const CANDIDATE_FILE = "candidate.json";

const RELEASE_WORKFLOW = ".github/workflows/bump_publish.yml";

const invalid = (message: string, details: string[] = []): never => {
  throw new VerificationError("candidate-invalid", message, details);
};

/** Names only this repository publishes, so npm must never answer for them. */
export const isVitNodePackage = (name: string): boolean =>
  name.startsWith("@vitnode/") || name === "create-vitnode-app";

/**
 * The release's package list: the environment the release workflow sets, or
 * the workflow file itself, so the list has one owner.
 */
export const readReleasePackages = async (
  root: string,
): Promise<{ names: string[]; scaffold: string }> => {
  const workflow = await readFile(join(root, RELEASE_WORKFLOW), "utf8");
  const read = (key: string): string =>
    process.env[key] ??
    new RegExp(`^  ${key}: "([^"\\n]+)"$`, "m").exec(workflow)?.[1] ??
    invalid(`${key} is neither set nor defined in ${RELEASE_WORKFLOW}.`);
  const names = read("PUBLISHED_PACKAGES").split(/\s+/).filter(Boolean);
  const scaffold = read("SCAFFOLD_PACKAGE").trim();
  if (!names.includes(scaffold)) {
    invalid(`PUBLISHED_PACKAGES does not include the scaffold "${scaffold}".`);
  }

  return { names, scaffold };
};

const targetsOf = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : typeof value === "object" && value !== null
      ? Object.values(value).flatMap(targetsOf)
      : [];

/**
 * Compares the entry points `package.json` promises with the tarball. A
 * package packed before its build has a valid manifest and no `dist`, so it
 * lacks a command or every export. A few missing exports are a defect of the
 * package itself, and the release ships it like that.
 */
const checkEntries = (
  { bin, exports }: TarballManifest,
  files: string[],
): { missing: string[]; unbuilt: boolean } => {
  const isMissing = (target: string): boolean => {
    const [prefix, suffix] = target.replace(/^\.\//, "").split("*");

    return suffix === undefined
      ? !files.includes(prefix)
      : !files.some(file => file.startsWith(prefix) && file.endsWith(suffix));
  };
  const commands = [...new Set(targetsOf(bin))].filter(isMissing);
  const targets = [...new Set(targetsOf(exports))];
  const missing = targets.filter(isMissing);

  return {
    missing: [...commands, ...missing],
    unbuilt:
      commands.length > 0 ||
      (targets.length > 0 && missing.length === targets.length),
  };
};

/**
 * Packs the release with the release's own packer into `directory` and writes
 * `candidate.json` beside the tarballs. Never asks npm: a workspace dependency
 * outside the release is a problem here, because the test registry has no
 * other copy to serve.
 */
export const packCandidate = async ({
  directory,
  log,
  root,
  runId,
}: {
  directory: string;
  log: (message: string) => void;
  root: string;
  runId: string;
}): Promise<Candidate> => {
  const { names, scaffold } = await readReleasePackages(root);
  const run = (command: string, args: string[]): string =>
    execFileSync(command, args, { cwd: root, encoding: "utf8" }).trim();
  // Before packing: the packer borrows LICENSE.md for the packages without one.
  const source = {
    dirty: run("git", ["status", "--porcelain"]) !== "",
    sha: run("git", ["rev-parse", "HEAD"]),
  };

  await mkdir(directory, { recursive: true });
  let release: ReturnType<typeof resolveRelease>;
  let result: ReturnType<typeof packRelease>;
  try {
    release = resolveRelease({ requested: names, root, scaffold });
    log(`Packing ${release.order.length} packages at ${release.version}`);
    result = packRelease(release, {
      destination: directory,
      isOnNpm: () => false,
    });
  } catch (error) {
    return invalid(error instanceof Error ? error.message : String(error));
  }

  const { packed, problems } = result;
  const packages: CandidatePackage[] = [];
  const warnings = outdatedApiTemplates(root).map(
    name =>
      `${scaffold}: ${name} differs from apps/api, and the version bump will replace it`,
  );
  for (const { name, tarball } of packed) {
    const bytes = await readFile(tarball);
    const { missing, unbuilt } = checkEntries(
      readTarballManifest(tarball),
      listTarball(tarball),
    );
    if (unbuilt) {
      problems.push(`${name}: packed before its build, no ${missing[0]}`);
    } else if (missing.length > 0) {
      warnings.push(`${name}: exports missing files: ${missing.join(", ")}`);
    }
    packages.push({
      filename: basename(tarball),
      integrity: integrityOf(bytes),
      name,
      shasum: shasumOf(bytes),
      size: bytes.length,
      version: release.version,
    });
  }
  if (problems.length > 0) invalid("The packed tarballs are broken.", problems);

  const candidate: Candidate = {
    createdAt: new Date().toISOString(),
    formatVersion: 1,
    packages,
    runId,
    source,
    target: { scaffold, version: release.version },
    toolchain: {
      arch: process.arch,
      bun: run("bun", ["--version"]),
      node: process.versions.node,
      platform: process.platform,
    },
    warnings,
  };
  await writeFile(
    join(directory, CANDIDATE_FILE),
    `${JSON.stringify(candidate, null, 2)}\n`,
  );

  return candidate;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasStrings = (value: unknown, keys: string[]): boolean =>
  isRecord(value) &&
  keys.every(key => typeof value[key] === "string" && value[key] !== "");

const PACKAGE_STRINGS = ["filename", "integrity", "name", "shasum", "version"];

const shapeProblems = (value: unknown): string[] => {
  if (!isRecord(value)) return ["is not an object"];
  if (value.formatVersion !== 1) {
    return [`formatVersion is ${String(value.formatVersion)}, expected 1`];
  }

  const { packages, source, target } = value;
  const problems = [
    ...(hasStrings(value, ["createdAt", "runId"])
      ? []
      : ["createdAt or runId is missing"]),
    ...(hasStrings(source, ["sha"]) &&
    typeof (source as Record<string, unknown>).dirty === "boolean"
      ? []
      : ["source is malformed"]),
    ...(hasStrings(target, ["scaffold", "version"])
      ? []
      : ["target is malformed"]),
    ...(hasStrings(value.toolchain, ["arch", "bun", "node", "platform"])
      ? []
      : ["toolchain is malformed"]),
    ...(Array.isArray(value.warnings) ? [] : ["warnings is missing"]),
  ];
  if (!Array.isArray(packages) || packages.length === 0) {
    return [...problems, "packages is empty"];
  }

  const names = new Set<string>();
  packages.forEach((entry: unknown, index) => {
    if (
      !hasStrings(entry, PACKAGE_STRINGS) ||
      !Number.isInteger((entry as CandidatePackage).size)
    ) {
      problems.push(`packages[${index}] is malformed`);

      return;
    }
    const { filename, name, version } = entry as CandidatePackage;
    if (!/^[\w][\w.+-]*\.tgz$/.test(filename)) {
      problems.push(`${name} has an unsafe filename "${filename}"`);
    }
    if (!isVitNodePackage(name)) problems.push(`${name} is not a VitNode name`);
    if (names.has(name)) problems.push(`${name} is listed twice`);
    names.add(name);
    if (isRecord(target) && version !== target.version) {
      problems.push(`${name} is ${version}, not ${String(target.version)}`);
    }
  });
  if (isRecord(target) && !names.has(String(target.scaffold))) {
    problems.push("the scaffold is not among the packages");
  }

  return problems;
};

/** Reads `candidate.json` and re-hashes every tarball it names. */
export const loadCandidate = async (directory: string): Promise<Candidate> => {
  const path = join(directory, CANDIDATE_FILE);
  const parsed = await readFile(path, "utf8")
    .then(text => JSON.parse(text) as unknown)
    .catch((error: unknown) =>
      invalid(`Can't read ${path}: ${(error as Error).message}`),
    );
  const problems = shapeProblems(parsed);
  if (problems.length > 0) invalid(`${path} is not a candidate.`, problems);

  const candidate = parsed as Candidate;
  for (const { filename, integrity, name, size } of candidate.packages) {
    const bytes = await readFile(join(directory, filename)).catch(() => null);
    if (bytes === null) problems.push(`${name}: ${filename} is missing`);
    else if (bytes.length !== size || integrityOf(bytes) !== integrity) {
      problems.push(`${name}: ${filename} changed after it was packed`);
    }
  }
  if (problems.length > 0) {
    invalid("The tarballs do not match candidate.json.", problems);
  }

  return candidate;
};
