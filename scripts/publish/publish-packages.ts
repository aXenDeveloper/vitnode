/**
 * Publishes the verified tarballs of a release to npm.
 *
 *   tsx scripts/publish/publish-packages.ts --tag canary \
 *     --candidate <folder> --digest <sha256 of candidate.json>
 *   tsx scripts/publish/publish-packages.ts --tag canary --dry-run
 *
 * Only a dry run may leave out the candidate: it packs and checks the checkout,
 * and publishes nothing.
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
 * So: Bun packs and `pack.ts` checks what is inside each tarball, the release
 * workflow installs and tests exactly those files without any credentials, and
 * this script hands the same bytes to npm. Every tarball is compared with the
 * verified manifest before the first one is published. A version already on
 * npm is skipped when it has the same bytes, so a failed release can be run
 * again in `publish` mode; with other bytes, the release stops.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { fail, packRelease, resolveRelease } from "./pack.ts";
import {
  publishedProblems,
  readVerifiedCandidate,
  type VerifiedPackage,
} from "./verified-candidate.ts";

/** The dist-tag a release goes out under, and the versions it accepts. */
const TAGS: Record<string, (version: string) => boolean> = {
  canary: version => version.includes("-canary."),
  rc: version => version.includes("-rc."),
  latest: version => !version.includes("-"),
};

/** npm's integrity for `name@version`, or `null` when npm doesn't have it. */
const publishedIntegrity = (name: string, version: string): null | string => {
  const result = spawnSync(
    "npm",
    ["view", `${name}@${version}`, "dist.integrity", "--json"],
    { encoding: "utf8" },
  );
  if (result.status === 0) {
    // npm prints nothing for a version that isn't there.
    const output = result.stdout.trim();

    return output === "" ? null : (JSON.parse(output) as string);
  }
  if (/E404|404 Not Found/.test(result.stderr)) return null;

  return fail(
    `npm view ${name}@${version} failed:\n${result.stderr || result.stdout}`,
  );
};

const main = () => {
  const { values } = parseArgs({
    options: {
      candidate: { type: "string" },
      digest: { type: "string" },
      "dry-run": { type: "boolean", default: false },
      tag: { type: "string" },
    },
  });
  const tag = values.tag ?? "";
  const dryRun = values["dry-run"];
  if (!(tag in TAGS)) {
    fail(`--tag must be one of ${Object.keys(TAGS).join(", ")}, got "${tag}".`);
  }

  if (values.candidate === undefined && !dryRun) {
    fail("Only a verified candidate can be published: pass --candidate.");
  }

  const scaffold = process.env.SCAFFOLD_PACKAGE ?? "";
  const requested = (process.env.PUBLISHED_PACKAGES ?? "")
    .split(/\s+/)
    .filter(Boolean);

  const release = resolveRelease({
    checkVersion: version => {
      if (!TAGS[tag](version)) {
        fail(`Version ${version} does not belong under the "${tag}" tag.`);
      }
    },
    requested,
    root: process.cwd(),
    scaffold,
  });
  const { order, version } = release;

  const temporary =
    values.candidate === undefined
      ? mkdtempSync(join(tmpdir(), "vitnode-publish-"))
      : null;
  const published = new Map<string, null | string>();
  let packed: (Omit<VerifiedPackage, "integrity"> & { integrity?: string })[];
  let problems: string[];
  if (temporary === null) {
    const verified = readVerifiedCandidate({
      digest: values.digest ?? "",
      directory: values.candidate ?? "",
      order,
      version,
    });
    if (verified.problems.length === 0) {
      for (const name of order) {
        published.set(name, publishedIntegrity(name, version));
      }
    }
    packed = verified.packed;
    problems = [
      ...verified.problems,
      ...publishedProblems(verified.packed, published),
    ];
  } else {
    console.log(
      `Packing ${order.length} packages at ${version} into ${temporary}`,
    );
    ({ packed, problems } = packRelease(release, {
      destination: temporary,
      isOnNpm: (name, other) => publishedIntegrity(name, other) !== null,
    }));
    for (const name of order) {
      published.set(name, publishedIntegrity(name, version));
    }
  }
  const isPublished = (name: string) => (published.get(name) ?? null) !== null;

  if (problems.length > 0) {
    fail(
      `Nothing was published. Fix these first:\n${problems
        .map(problem => `  - ${problem}`)
        .join("\n")}`,
    );
  }

  for (const { name } of packed) {
    console.log(
      `  ✔ ${name}@${version} ${isPublished(name) ? "(already on npm, skipped)" : ""}`,
    );
  }

  if (dryRun) {
    console.log(
      `Dry run: nothing published. The checked tarballs are in ${temporary ?? values.candidate ?? ""}`,
    );
    return;
  }

  for (const { name, tarball } of packed) {
    if (isPublished(name)) continue;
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

  console.log(`✔ Published ${version} under "${tag}".`);
};

try {
  main();
} catch (error) {
  console.error(`❌ ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
