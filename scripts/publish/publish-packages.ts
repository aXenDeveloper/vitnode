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
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import { fail, packRelease, resolveRelease } from "./pack.ts";

/** The dist-tag a release goes out under, and the versions it accepts. */
const TAGS: Record<string, (version: string) => boolean> = {
  canary: version => version.includes("-canary."),
  rc: version => version.includes("-rc."),
  latest: version => !version.includes("-"),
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

  const destination = mkdtempSync(join(tmpdir(), "vitnode-publish-"));
  console.log(
    `Packing ${order.length} packages at ${version} into ${destination}`,
  );

  const { packed: tarballs, problems } = packRelease(release, {
    destination,
    isOnNpm,
  });
  const packed = tarballs.map(entry => ({
    ...entry,
    onNpm: isOnNpm(entry.name, version),
  }));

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
