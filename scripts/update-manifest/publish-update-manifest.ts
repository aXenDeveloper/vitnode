import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type {
  GitHubReleaseMetadata,
  PublishedPackage,
} from "../../packages/api/scripts/update-manifest/merge.ts";
import type { UpgradeGuides } from "../../packages/api/scripts/update-manifest/upgrade-guides.ts";
import type { UpdateManifest } from "../../packages/api/src/lib/updates/manifest.ts";

import { CODEMODS } from "../../packages/api/scripts/cli/upgrade/codemods.ts";
import {
  applySecurityUpdates,
  channelForReleaseType,
  mergeRelease,
  parseSecurityUpdatesInput,
  readPublishedManifest,
  requiresCoreFrom,
  serializeUpdateManifest,
} from "../../packages/api/scripts/update-manifest/merge.ts";
import {
  mergeUpgradeGuides,
  parseUpgradeGuidesSource,
  readPublishedGuides,
  serializeUpgradeGuides,
  UPGRADE_GUIDES_FILE,
} from "../../packages/api/scripts/update-manifest/upgrade-guides.ts";
import { API_PACKAGE } from "../../packages/api/src/framework/plugin-routes/core.ts";

/**
 * Publishes VitNode's official update manifest to the `update-manifest` branch,
 * served at https://raw.githubusercontent.com/<repo>/update-manifest/updates.json.
 *
 *   release     after a successful npm publish: adds the published versions
 *   security-updates  replaces the security updates with `security/security-updates.json`
 *   guides      adds the released entries of `upgrade-guides/upgrade-guides.json`
 *               to `upgrade-guides.v1.json`, next to `updates.json`
 *   check       validates `security/security-updates.json` and exits
 *   check-guides  validates `upgrade-guides/upgrade-guides.json` and exits
 *
 * `release` publishes the guides too, in the same commit as the versions.
 * Every write fetches the branch, merges, and pushes; a push that loses a race
 * is retried from a fresh fetch, so concurrent runs cannot overwrite each other.
 */

const BRANCH = process.env.UPDATE_MANIFEST_BRANCH ?? "update-manifest";
const FILE = "updates.json";
const SECURITY_UPDATES_FILE = join("security", "security-updates.json");
const GUIDES_SOURCE_FILE = join("upgrade-guides", "upgrade-guides.json");
const MAX_PUSH_ATTEMPTS = 5;
/** The built-in plugin's logical id, which installs check updates against. */
const CORE_ID = "@vitnode/core";

const workspace = process.env.GITHUB_WORKSPACE ?? process.cwd();

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const requireEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);

  return value;
};

const run = (
  command: string,
  args: string[],
  options: { cwd?: string; allowFailure?: boolean } = {},
): null | string => {
  try {
    return execFileSync(command, args, {
      cwd: options.cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    if (options.allowFailure) return null;
    // The remote URL carries the token; never echo the arguments.
    const stderr =
      typeof error === "object" && error !== null && "stderr" in error
        ? String(error.stderr).replaceAll(/x-access-token:[^@]+@/g, "***@")
        : "";
    throw new Error(`\`${command} ${args[0] ?? ""}\` failed. ${stderr}`.trim());
  }
};

interface WorkspacePackage {
  dependencies: Record<string, string>;
  dir: string;
  name: string;
  version: null | string;
}

const MANIFEST_FILES = ["src/manifest.gen.ts", "src/manifest.ts"];

/**
 * The plugin manifest a package ships: its logical id and update feed. The id
 * is usually the package name, but not always - `@vitnode/api` ships the
 * built-in plugin, whose id stays `@vitnode/core`.
 */
const manifestOf = async (
  dir: string,
): Promise<null | { id: null | string; updatesUrl: null | string }> => {
  const file = MANIFEST_FILES.map(name => join(dir, name)).find(existsSync);
  if (file === undefined) return null;

  const { manifest } = (await import(pathToFileURL(file).href)) as {
    manifest?: { id?: string; updates?: null | { url?: string } };
  };

  return {
    id: manifest?.id ?? null,
    updatesUrl: manifest?.updates?.url ?? null,
  };
};

const readWorkspacePackages = (): Map<string, WorkspacePackage> => {
  const packages = new Map<string, WorkspacePackage>();

  for (const group of ["packages", "plugins", "apps"]) {
    const root = join(workspace, group);
    if (!existsSync(root)) continue;

    for (const dir of readdirSync(root)) {
      const file = join(root, dir, "package.json");
      if (!existsSync(file)) continue;

      const json = JSON.parse(readFileSync(file, "utf8")) as {
        dependencies?: Record<string, string>;
        name?: string;
        peerDependencies?: Record<string, string>;
        version?: string;
      };
      if (!json.name) continue;

      packages.set(json.name, {
        dependencies: { ...json.peerDependencies, ...json.dependencies },
        dir: join(root, dir),
        name: json.name,
        version: json.version ?? null,
      });
    }
  }

  return packages;
};

const githubReleaseFor = (
  repository: string,
  tag: string,
): GitHubReleaseMetadata | null => {
  const output = run(
    "gh",
    [
      "release",
      "view",
      tag,
      "--repo",
      repository,
      "--json",
      "publishedAt,url,isDraft",
    ],
    { allowFailure: true },
  );
  if (output === null) return null;

  const release = JSON.parse(output) as {
    isDraft?: boolean;
    publishedAt?: null | string;
    url?: string;
  };
  if (release.isDraft || !release.publishedAt || !release.url) return null;

  return { publishedAt: release.publishedAt, url: release.url };
};

/**
 * The packages this run published that point at this feed. A package that is
 * published but declares another update source - or none - is not ours to
 * advertise here.
 */
const publishedPackages = async (
  feedUrl: string,
): Promise<PublishedPackage[]> => {
  const names = requireEnv("PUBLISHED_PACKAGES").split(/\s+/).filter(Boolean);
  const workspacePackages = readWorkspacePackages();
  const coreVersion = workspacePackages.get(CORE_ID)?.version ?? null;

  const packages: PublishedPackage[] = [];
  for (const name of names) {
    const pkg = workspacePackages.get(name);
    if (!pkg) throw new Error(`${name} is not a package in this workspace.`);

    const manifest = await manifestOf(pkg.dir);
    if (manifest?.updatesUrl?.toLowerCase() !== feedUrl.toLowerCase()) continue;
    if (!pkg.version) throw new Error(`${name} has no version.`);

    const id = manifest.id ?? name;
    if (packages.some(published => published.id === id)) {
      throw new Error(`Two published packages declare the plugin id ${id}.`);
    }

    const requiresCore =
      id === CORE_ID || coreVersion === null
        ? undefined
        : requiresCoreFrom(
            pkg.dependencies[CORE_ID] ?? pkg.dependencies[API_PACKAGE],
            coreVersion,
          );

    packages.push({ id, requiresCore, version: pkg.version });
  }

  return packages;
};

const publishToBranch = ({
  guides,
  message,
  repository,
  token,
  update = manifest => manifest,
}: {
  /** The maintained guides, when this run publishes them. */
  guides?: UpgradeGuides;
  message: string;
  repository: string;
  token: string;
  update?: (manifest: UpdateManifest) => UpdateManifest;
}): void => {
  const remote =
    process.env.UPDATE_MANIFEST_REMOTE ??
    `https://x-access-token:${token}@github.com/${repository}.git`;

  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_PUSH_ATTEMPTS; attempt++) {
    const dir = mkdtempSync(join(tmpdir(), "vitnode-update-manifest-"));
    try {
      run("git", ["init", "--quiet"], { cwd: dir });
      run("git", ["remote", "add", "origin", remote], { cwd: dir });
      run("git", ["config", "user.name", "github-actions[bot]"], { cwd: dir });
      run(
        "git",
        [
          "config",
          "user.email",
          "41898282+github-actions[bot]@users.noreply.github.com",
        ],
        { cwd: dir },
      );

      const fetched =
        run("git", ["fetch", "--quiet", "--depth", "1", "origin", BRANCH], {
          allowFailure: true,
          cwd: dir,
        }) !== null;
      if (fetched) {
        run("git", ["checkout", "--quiet", "-B", BRANCH, "FETCH_HEAD"], {
          cwd: dir,
        });
      } else {
        // First publication: a branch with nothing but the manifest on it.
        run("git", ["checkout", "--quiet", "--orphan", BRANCH], { cwd: dir });
      }

      const readBranchFile = (name: string) => {
        const path = join(dir, name);

        return existsSync(path) ? readFileSync(path, "utf8") : null;
      };
      const manifest = update(readPublishedManifest(readBranchFile(FILE)));
      const files = new Map([[FILE, serializeUpdateManifest(manifest)]]);
      if (guides !== undefined) {
        const merged = mergeUpgradeGuides(
          readPublishedGuides(readBranchFile(UPGRADE_GUIDES_FILE)),
          guides,
          manifest,
        );
        for (const entry of merged.heldBack) {
          console.log(`Held back until its release is out: ${entry}`);
        }
        files.set(UPGRADE_GUIDES_FILE, serializeUpgradeGuides(merged.guides));
      }

      const changed = [...files].filter(
        ([name, content]) => readBranchFile(name) !== content,
      );
      if (changed.length === 0) {
        console.log(
          `${[...files.keys()].join(" and ")} already up to date - nothing to push.`,
        );

        return;
      }

      for (const [name, content] of changed) {
        writeFileSync(join(dir, name), content);
        run("git", ["add", name], { cwd: dir });
      }
      run("git", ["commit", "--quiet", "-m", message], { cwd: dir });

      try {
        run("git", ["push", "--quiet", "origin", `HEAD:${BRANCH}`], {
          cwd: dir,
        });
      } catch (error) {
        lastError = error;
        console.warn(
          `Push attempt ${String(attempt)} failed: ${messageOf(error)}`,
        );
        continue;
      }
      console.log(
        `Published ${changed.map(([name]) => name).join(" and ")} to ${BRANCH}.`,
      );

      return;
    } finally {
      rmSync(dir, { force: true, recursive: true });
    }
  }

  throw new Error(
    `Could not publish to ${BRANCH} after ${String(MAX_PUSH_ATTEMPTS)} attempts. Last error: ${messageOf(lastError)}`,
    { cause: lastError },
  );
};

const readSecurityUpdates = () =>
  parseSecurityUpdatesInput(
    readFileSync(join(workspace, SECURITY_UPDATES_FILE), "utf8"),
  );

const readGuidesSource = () =>
  parseUpgradeGuidesSource(
    readFileSync(join(workspace, GUIDES_SOURCE_FILE), "utf8"),
    CODEMODS.map(({ id }) => id),
  );

const main = async () => {
  const mode = process.argv[2];

  if (mode === "check") {
    const input = readSecurityUpdates();
    const count = Object.values(input.securityUpdates).flat().length;
    console.log(
      `${SECURITY_UPDATES_FILE} is valid (${String(count)} security updates).`,
    );

    return;
  }

  if (mode === "check-guides") {
    const { changes, reviewed } = readGuidesSource();
    console.log(
      `${GUIDES_SOURCE_FILE} is valid (${String(changes.length)} changes, ${String(reviewed.length)} reviewed spans).`,
    );

    return;
  }

  const repository = requireEnv("GITHUB_REPOSITORY");
  const token = requireEnv("GITHUB_TOKEN");
  const feedUrl = `https://raw.githubusercontent.com/${repository}/${BRANCH}/${FILE}`;

  if (mode === "security-updates") {
    const input = readSecurityUpdates();
    publishToBranch({
      message: "chore: update security updates",
      repository,
      token,
      update: manifest => applySecurityUpdates(manifest, input),
    });

    return;
  }

  if (mode === "guides") {
    publishToBranch({
      guides: readGuidesSource(),
      message: "chore: update upgrade guides",
      repository,
      token,
    });

    return;
  }

  if (mode === "release") {
    const channel = channelForReleaseType(requireEnv("RELEASE_TYPE"));
    const packages = await publishedPackages(feedUrl);
    if (packages.length === 0) {
      console.log("No published package points at this update manifest.");

      return;
    }

    const coreVersion =
      packages.find(pkg => pkg.id === CORE_ID)?.version ?? packages[0]?.version;
    // Releases are tagged v<version> by the bump script; a run that skipped the
    // GitHub Release simply finds none, and the entry goes out without a date.
    const githubRelease = coreVersion
      ? githubReleaseFor(repository, `v${coreVersion}`)
      : null;
    if (githubRelease === null) {
      console.log(
        "No published GitHub Release for this version - publishedAt and the release URL are left out.",
      );
    }

    publishToBranch({
      guides: readGuidesSource(),
      message: `chore: publish ${packages
        .map(pkg => `${pkg.id}@${pkg.version}`)
        .join(", ")} to ${channel}`,
      repository,
      token,
      update: manifest =>
        mergeRelease(manifest, { channel, githubRelease, packages }),
    });

    return;
  }

  throw new Error(
    "Usage: publish-update-manifest.ts <release | security-updates | guides | check | check-guides>",
  );
};

main().catch((error: unknown) => {
  console.error(`❌ ${messageOf(error)}`);
  process.exit(1);
});
