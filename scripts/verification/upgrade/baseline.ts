import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import type { Candidate, CandidatePackage } from "../packages/candidate.ts";

import { VerificationError } from "../errors.ts";
import { integrityOf, shasumOf } from "../packages/tarball.ts";
import { tarballCache } from "../session.ts";

const NPM = "https://registry.npmjs.org";
const ATTEMPTS = 4;

/** What npm says about one published package. */
interface Published {
  gitHead?: string;
  integrity: string;
  publishedAt: string;
  tarball: string;
}

export interface BaselinePackage extends CandidatePackage {
  publishedAt: string;
  tarball: string;
}

/**
 * The published release a run starts from: `baseline.json`. Written once, and
 * every later step of the run reads this and never asks npm again.
 */
export interface Baseline {
  channel: string;
  /** Anything but `published` would be a weaker level of evidence. */
  evidence: "published";
  formatVersion: 1;
  /** Known once the customer's project is installed. */
  lockfile: null | { digest: string; file: string };
  packages: BaselinePackage[];
  profile: string;
  resolvedAt: string;
  runId: string;
  /** `--from`, or the rule that picked the version. */
  selection: "exact" | "newest-older";
  version: string;
}

const unavailable = (message: string, details: string[] = []) =>
  new VerificationError("baseline-unavailable", message, details);

/** Semver precedence, for the plain versions VitNode publishes. */
export const compareVersions = (a: string, b: string): number => {
  const parse = (version: string) => {
    const [core, ...rest] = version.split("-");

    return {
      core: core.split(".").map(Number),
      pre: rest.length === 0 ? [] : rest.join("-").split("."),
    };
  };
  const [left, right] = [parse(a), parse(b)];
  for (const index of [0, 1, 2]) {
    const difference = (left.core[index] ?? 0) - (right.core[index] ?? 0);
    if (difference !== 0) return difference;
  }
  // `2.0.0` comes after every `2.0.0-canary.*`.
  if (left.pre.length === 0 || right.pre.length === 0) {
    return right.pre.length - left.pre.length;
  }
  for (let index = 0; ; index += 1) {
    const [x, y] = [left.pre[index], right.pre[index]];
    if (x === undefined || y === undefined) {
      return left.pre.length - right.pre.length;
    }
    if (x === y) continue;
    const numbers = [Number(x), Number(y)];

    return numbers.every(Number.isInteger)
      ? numbers[0] - numbers[1]
      : x < y
        ? -1
        : 1;
  }
};

const download = async (url: string, signal: AbortSignal): Promise<Buffer> => {
  for (let attempt = 1; ; attempt += 1) {
    let failure: string;
    try {
      const response = await fetch(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
      });
      if (response.ok) return Buffer.from(await response.arrayBuffer());
      failure = `HTTP ${String(response.status)}`;
      if (response.status < 500 && response.status !== 429) attempt = ATTEMPTS;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    signal.throwIfAborted();
    if (attempt >= ATTEMPTS) {
      throw unavailable(`npm did not answer for ${url}: ${failure}.`, [
        "Behind an HTTPS proxy, set NODE_USE_ENV_PROXY=1.",
      ]);
    }
    await sleep(250 * 2 ** attempt, undefined, { signal });
  }
};

/** Every published version of `name`, never one of npm's movable tags. */
const readVersions = async (
  name: string,
  signal: AbortSignal,
): Promise<Map<string, Published>> => {
  const { time, versions } = JSON.parse(
    (await download(`${NPM}/${name.replace("/", "%2f")}`, signal)).toString(
      "utf8",
    ),
  ) as {
    time: Record<string, string>;
    versions: Record<
      string,
      { dist: { integrity?: string; tarball: string }; gitHead?: string }
    >;
  };

  return new Map(
    Object.entries(versions).flatMap(([version, { dist, gitHead }]) =>
      dist.integrity?.startsWith("sha512-")
        ? [
            [
              version,
              {
                gitHead,
                integrity: dist.integrity,
                publishedAt: time[version],
                tarball: dist.tarball,
              },
            ] as const,
          ]
        : [],
    ),
  );
};

/** The published bytes, from the shared cache when they still match. */
const readTarball = async (
  { integrity, tarball }: Published,
  cache: string,
  signal: AbortSignal,
): Promise<Buffer> => {
  const path = join(
    cache,
    `${createHash("sha256").update(integrity).digest("hex")}.tgz`,
  );
  const cached = await readFile(path).catch(() => null);
  if (cached !== null && integrityOf(cached) === integrity) return cached;
  const bytes = await download(tarball, signal);
  if (integrityOf(bytes) !== integrity) {
    throw unavailable(`${tarball} does not match the integrity npm lists.`);
  }
  const partial = `${path}.${randomUUID()}`;
  await writeFile(partial, bytes);
  await rename(partial, path);

  return bytes;
};

/**
 * Finds the release to upgrade from and saves its tarballs in `directory`.
 *
 * A release only counts when npm has every package the customer installs under
 * that one version: a publish that stopped halfway is not something anybody
 * can install. There is no fallback. Without a baseline the run fails, because
 * a fresh install says nothing about an upgrade.
 */
export const resolveBaseline = async ({
  cache = tarballCache(),
  candidate,
  directory,
  from,
  profile,
  required,
  runId,
  signal,
}: {
  cache?: string;
  candidate: Candidate;
  directory: string;
  from?: string;
  profile: string;
  /** Every VitNode package the customer's project and its setup install. */
  required: readonly string[];
  runId: string;
  signal: AbortSignal;
}): Promise<{ baseline: Baseline; release: Candidate }> => {
  const target = candidate.target.version;
  if (from !== undefined && compareVersions(from, target) >= 0) {
    throw new VerificationError(
      "usage",
      `--from ${from} is not older than the candidate ${target}.`,
      [
        "npm's build of the same version has other bytes, but no customer's lockfile would ever move from one to the other.",
      ],
    );
  }
  const published = new Map(
    await Promise.all(
      required.map(
        async name => [name, await readVersions(name, signal)] as const,
      ),
    ),
  );
  const missingAt = (version: string) =>
    required.filter(name => !published.get(name)?.has(version));

  const older = [
    ...new Set([...published.values()].flatMap(map => [...map.keys()])),
  ]
    .filter(
      version =>
        compareVersions(version, target) < 0 &&
        version.split(".")[0] === target.split(".")[0],
    )
    .sort(compareVersions);
  const version = from ?? older.findLast(name => missingAt(name).length === 0);
  if (version === undefined) {
    throw unavailable(`No complete release before ${target} is on npm.`);
  }
  const missing = missingAt(version);
  if (missing.length > 0) {
    throw unavailable(
      `${version} is not a complete release: npm has no ${missing.join(", ")}.`,
      [
        `Complete ones: ${older.filter(name => missingAt(name).length === 0).join(", ")}`,
      ],
    );
  }

  await mkdir(directory, { recursive: true });
  await mkdir(cache, { recursive: true });
  let gitHead: string | undefined;
  const packages = await Promise.all(
    required.map(async (name): Promise<BaselinePackage> => {
      const entry = published.get(name)?.get(version);
      if (entry === undefined) throw unavailable(`${name} disappeared.`);
      const bytes = await readTarball(entry, cache, signal);
      const filename = `${name.replace("@", "").replace("/", "-")}-${version}.tgz`;
      await writeFile(join(directory, filename), bytes);
      gitHead ??= entry.gitHead;

      return {
        filename,
        integrity: entry.integrity,
        name,
        publishedAt: entry.publishedAt,
        shasum: shasumOf(bytes),
        size: bytes.length,
        tarball: entry.tarball,
        version,
      };
    }),
  );
  const resolvedAt = new Date().toISOString();

  return {
    baseline: {
      channel: /-([a-z]+)/.exec(version)?.[1] ?? "stable",
      evidence: "published",
      formatVersion: 1,
      lockfile: null,
      packages,
      profile,
      resolvedAt,
      runId,
      selection: from === undefined ? "newest-older" : "exact",
      version,
    },
    // The shape the registry and the installed-tree check already read.
    release: {
      createdAt: resolvedAt,
      formatVersion: 1,
      packages,
      runId,
      source: { dirty: false, sha: gitHead ?? `npm ${version}` },
      target: { scaffold: candidate.target.scaffold, version },
      toolchain: candidate.toolchain,
      warnings: [],
    },
  };
};
