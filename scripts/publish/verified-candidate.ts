/**
 * The tarballs a release was verified with, read back before they go to npm.
 * Nothing here publishes or asks npm.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";

import type { PackedPackage } from "./pack.ts";

export interface VerifiedPackage extends PackedPackage {
  /** `sha512-<base64>`, the way npm reports it. */
  integrity: string;
}

const integrityOf = (path: string): string =>
  `sha512-${createHash("sha512").update(readFileSync(path)).digest("base64")}`;

/**
 * Compares the folder with the digest the verified run reported and with the
 * release this checkout describes. Any difference is a problem: the packages
 * that passed are the only ones that may be published.
 */
export const readVerifiedCandidate = ({
  digest,
  directory,
  order,
  version,
}: {
  /** SHA-256 of `candidate.json`, from the job that packed it. */
  digest: string;
  directory: string;
  /** The packages of the release in publish order. */
  order: readonly string[];
  version: string;
}): { packed: VerifiedPackage[]; problems: string[] } => {
  const manifestPath = join(directory, "candidate.json");
  if (!existsSync(manifestPath)) {
    return { packed: [], problems: [`${manifestPath} does not exist`] };
  }
  const bytes = readFileSync(manifestPath);
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (!/^[0-9a-f]{64}$/.test(digest) || actual !== digest) {
    // Nothing in a manifest nobody verified is worth reading.
    return {
      packed: [],
      problems: [
        `candidate.json has the digest ${actual}, verified was "${digest}"`,
      ],
    };
  }

  const manifest = JSON.parse(bytes.toString()) as {
    packages: { filename: string; integrity: string; name: string }[];
    source: { dirty: boolean };
    target: { version: string };
  };
  const problems: string[] = [];
  if (manifest.target.version !== version) {
    problems.push(
      `the candidate is ${manifest.target.version}, this checkout is ${version}`,
    );
  }
  const names = manifest.packages.map(({ name }) => name);
  if (JSON.stringify(names) !== JSON.stringify(order)) {
    problems.push(
      `the candidate has ${names.join(", ")}, the release has ${order.join(", ")}`,
    );
  }
  const packed = manifest.packages.map(({ filename, integrity, name }) => {
    const tarball = join(directory, basename(filename));
    if (!existsSync(tarball)) {
      problems.push(`${name}: ${filename} is missing`);
    } else if (integrityOf(tarball) !== integrity) {
      problems.push(
        `${name}: ${filename} is not the tarball that was verified`,
      );
    }

    return { integrity, name, tarball };
  });

  return { packed, problems };
};

/**
 * A repeated release may skip what npm already has, but only when npm has the
 * same bytes. `published` maps a name to npm's integrity, or `null`.
 */
export const publishedProblems = (
  packed: readonly VerifiedPackage[],
  published: ReadonlyMap<string, null | string>,
): string[] =>
  packed.flatMap(({ integrity, name }) => {
    const existing = published.get(name) ?? null;

    return existing === null || existing === integrity
      ? []
      : [
          `${name}: npm already has this version with other contents (${existing}). Compare the two, then release a new version.`,
        ];
  });
