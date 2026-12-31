import compare from "semver/functions/compare.js";
import gt from "semver/functions/gt.js";
import gte from "semver/functions/gte.js";
import lte from "semver/functions/lte.js";
import satisfies from "semver/functions/satisfies.js";
import valid from "semver/functions/valid.js";

import type { SecurityUpdateFinding } from "../../../src/lib/updates/evaluate";
import type {
  UpdateChannel,
  UpdatePackage,
} from "../../../src/lib/updates/manifest";
import type { ResultIssue } from "../json/result";
import type { Inventory, InventoryPackage, PackageKind } from "./inventory";
import type {
  FeedResult,
  RegistryResult,
  RegistryVersion,
  UpgradeAdapters,
} from "./sources";

import {
  API_PACKAGE,
  CORE_PLUGIN_ID,
} from "../../../src/framework/plugin-routes/core";
import {
  evaluateUpdate,
  normalizeInstalledVersions,
} from "../../../src/lib/updates/evaluate";
import {
  channelOfVersion,
  versionInRange,
} from "../../../src/lib/updates/manifest";
import { ConfigError } from "../errors";
import { accepts } from "./ranges";

export interface UpgradeRequest {
  /** `null`: the channel the project is on. */
  channel: null | UpdateChannel;
  securityOnly: boolean;
  /** One exact version of core. */
  target: null | string;
}

/**
 * What an update source said.
 *
 * - `ok`: read, and it covers the packages asked about.
 * - `disabled`: the project turned update checks off.
 * - `offline`, `failed`, `unsupported`: no usable answer, so nothing is known.
 * - `stale`: npm has a newer release on the channel than the feed announces.
 */
export type SourceStatus =
  | "disabled"
  | "failed"
  | "offline"
  | "ok"
  | "stale"
  | "unsupported";

export interface UpgradeSource {
  detail: null | string;
  status: SourceStatus;
  url: string;
}

/** `unknown` is never good news: something could not be decided. */
export type DecisionStatus = "available" | "blocked" | "unknown" | "upToDate";

export type Compatibility = "compatible" | "incompatible" | "unknown";

export interface PackageDecision {
  advisories: SecurityUpdateFinding[];
  /** Of the version this decision ends on, with the core it ends on. */
  compatibility: Compatibility | null;
  id: string;
  /** Distinct installed versions, newest first. */
  installed: string[];
  kind: PackageKind;
  /** The newest release on the channel, whether or not it was chosen. */
  latest: null | string;
  /** Why this version, in one sentence. */
  reason: string;
  /** Where the decision comes from. */
  source: "feed" | "none" | "registry";
  status: DecisionStatus;
  target: null | string;
}

export interface Resolution {
  blockers: ResultIssue[];
  channel: null | UpdateChannel;
  /** The core version everything else has to work with. */
  core: null | string;
  packages: PackageDecision[];
  /** What a person has to look at, because no metadata answers it. */
  reviews: ResultIssue[];
  sources: UpgradeSource[];
  status: DecisionStatus;
  warnings: ResultIssue[];
}

export interface ResolveInput {
  feeds: ReadonlyMap<string, "disabled" | FeedResult>;
  inventory: Inventory;
  nodeVersion: string;
  registry: ReadonlyMap<string, RegistryResult>;
  request: UpgradeRequest;
}

/** Reads every feed and package page the inventory needs, a few at a time. */
export const readSources = async (
  { packages, updates }: Inventory,
  adapters: Pick<UpgradeAdapters, "feed" | "registry">,
): Promise<Pick<ResolveInput, "feeds" | "registry">> => {
  const registry = new Map<string, RegistryResult>();
  const urls = [
    ...new Set(
      packages.flatMap(({ feedUrl }) => (feedUrl === null ? [] : [feedUrl])),
    ),
  ].sort();
  const answers = await Promise.all(
    urls.map(async url =>
      // A setting nobody can read may well be "off".
      updates.enabled === true ? adapters.feed(url) : ("disabled" as const),
    ),
  );
  // In a fixed order: a plan's id must not depend on who answers first.
  const feeds = new Map(
    urls.map((url, index) => [url, answers[index] ?? "disabled"] as const),
  );
  const pending = packages.map(({ id }) => id);
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let id = pending.shift(); id !== undefined; id = pending.shift()) {
        registry.set(id, await adapters.registry(id));
      }
    }),
  );

  return { feeds, registry };
};

const CORE_IDS = [CORE_PLUGIN_ID, API_PACKAGE];

/**
 * What a published version asks of core. Core's packages share one version, so
 * the target has to fit every range.
 */
const declaredCoreRanges = ({
  dependencies,
  peerDependencies,
}: RegistryVersion): string[] =>
  CORE_IDS.flatMap(id => peerDependencies[id] ?? dependencies[id] ?? []);

const versionsOf = (
  result: RegistryResult | undefined,
): Record<string, RegistryVersion> =>
  result?.status === "ok" ? result.versions : {};

const isAffected = (entry: undefined | UpdatePackage, version: string) =>
  entry?.securityUpdates.find(({ affected }) =>
    versionInRange(version, affected),
  );

const byVersion = (a: string, b: string) => compare(a, b);

interface Candidate {
  compatibility: Compatibility;
  problems: ResultIssue[];
  reason: string;
  source: PackageDecision["source"];
  /** `null` when no version works. */
  version: null | string;
}

const NOT_INSTALLED: Candidate = {
  compatibility: "unknown",
  problems: [],
  reason: "It isn't installed.",
  source: "none",
  version: null,
};

/**
 * Chooses versions from what the feeds and the registry declare. Pure, and
 * careful in one direction: a missing answer becomes `unknown` or a blocker,
 * never "up to date" or "compatible".
 */
export const resolveUpgrade = ({
  feeds,
  inventory,
  nodeVersion,
  registry,
  request,
}: ResolveInput): Resolution => {
  const blockers: ResultIssue[] = [];
  const reviews: ResultIssue[] = [];
  const warnings: ResultIssue[] = [...inventory.issues];
  const { packages, updates } = inventory;

  const feedOf = (entry: InventoryPackage): undefined | UpdatePackage => {
    const feed = entry.feedUrl === null ? undefined : feeds.get(entry.feedUrl);

    return feed === undefined || feed === "disabled" || feed.status !== "ok"
      ? undefined
      : feed.manifest.packages[entry.feedId];
  };
  const readable = (entry: InventoryPackage): boolean => {
    const feed = entry.feedUrl === null ? undefined : feeds.get(entry.feedUrl);

    return feed !== undefined && feed !== "disabled" && feed.status === "ok";
  };
  const installedOf = ({ copies, installed }: InventoryPackage) =>
    normalizeInstalledVersions([
      ...installed.map(({ version }) => version),
      ...copies.map(({ version }) => version),
    ]);

  const corePackages = packages.filter(({ kind }) => kind === "core");
  const api = corePackages.find(({ id }) => id === API_PACKAGE);
  const [firstCore] = corePackages;
  if (firstCore === undefined) {
    throw new ConfigError("No package.json here declares @vitnode/api.", {
      code: "upgrade.no_core",
      hint: "Run the command inside a VitNode app or workspace.",
    });
  }
  const coreInstalled = normalizeInstalledVersions(
    corePackages.flatMap(entry => [
      ...entry.installed.map(({ version }) => version),
      ...entry.copies.map(({ version }) => version),
    ]),
  );
  const [current] = coreInstalled.versions;
  const channel =
    request.channel ??
    (request.target === null ? null : channelOfVersion(request.target)) ??
    updates.channel ??
    (current === undefined ? null : channelOfVersion(current));

  const sources = [...feeds].map(([url, feed]): UpgradeSource => {
    if (feed === "disabled") {
      return {
        detail:
          updates.enabled === null
            ? "The project's updates setting can't be read."
            : "Update checks are off in the API config.",
        status: "disabled",
        url,
      };
    }

    return feed.status === "ok"
      ? { detail: null, status: "ok", url }
      : { detail: feed.detail, status: feed.status, url };
  });
  for (const { detail, status, url } of sources) {
    if (status === "ok") continue;
    warnings.push({
      code: `upgrade.feed_${status}`,
      details: [url],
      message: detail ?? "The update feed can't be used.",
      nextStep:
        status === "disabled"
          ? "Turn on updates.enabled, or choose a version yourself with --target."
          : status === "unsupported"
            ? "Use a newer VitNode CLI, which can read this feed."
            : "Try again later, or choose a version yourself with --target.",
    });
  }

  const failed = [...registry].flatMap(([id, result]) =>
    result.status === "failed" || result.status === "offline"
      ? [{ detail: result.detail, id }]
      : [],
  );

  const base = { channel, sources, warnings };
  const stop = (issue: ResultIssue): Resolution => ({
    ...base,
    blockers: [issue],
    core: current ?? null,
    packages: packages.map(entry => ({
      advisories: [],
      compatibility: null,
      id: entry.id,
      installed: installedOf(entry).versions,
      kind: entry.kind,
      latest: null,
      reason: issue.message,
      source: "none",
      status: "unknown",
      target: null,
    })),
    reviews,
    status: "blocked",
  });

  if (current === undefined || coreInstalled.hasUnknownVersion) {
    return stop({
      code: "upgrade.not_installed",
      message:
        "Some VitNode packages are declared but not installed, so their versions are unknown.",
      nextStep: "Install the project's dependencies, then run this again.",
    });
  }
  if (failed.length > 0) {
    return stop({
      code: "upgrade.registry_unavailable",
      details: failed.map(({ detail, id }) => `${id}: ${detail}`).sort(),
      message:
        "The npm registry gave no usable answer, so no version can be confirmed.",
      nextStep: "Check the connection and the registry in .npmrc, then retry.",
    });
  }
  if (channel === null) {
    return stop({
      code: "upgrade.channel_unknown",
      message: `Version ${current} is on no channel VitNode knows.`,
      nextStep:
        "Name one with --channel stable, --channel rc or --channel canary.",
    });
  }
  const installedChannel = channelOfVersion(current);
  if (installedChannel !== null && channel !== installedChannel) {
    warnings.push({
      code: "upgrade.channel_change",
      message: `The project moves from the ${installedChannel} channel to ${channel}.`,
      nextStep: "Check that you want releases of that channel from now on.",
    });
  }

  const coreFeed = feedOf(firstCore);
  /** Published for every core package this project uses. */
  const isPublished = (version: string) =>
    corePackages.every(({ id }) =>
      Object.hasOwn(versionsOf(registry.get(id)), version),
    );
  const channelTarget = coreFeed?.channels[channel] ?? null;
  if (
    coreFeed !== undefined &&
    channelTarget === null &&
    request.target === null &&
    !request.securityOnly
  ) {
    return stop({
      code: "upgrade.channel_empty",
      message: `VitNode has published nothing on the ${channel} channel.`,
      nextStep:
        "Choose another one with --channel, or change updates.channel in the API config.",
    });
  }
  const newestPublished =
    Object.keys(versionsOf(registry.get(api?.id ?? firstCore.id)))
      .filter(
        version =>
          valid(version) !== null &&
          channelOfVersion(version) === channel &&
          isPublished(version),
      )
      .sort(byVersion)
      .at(-1) ?? null;
  const isStale =
    channelTarget !== null &&
    ((newestPublished !== null && gt(newestPublished, channelTarget)) ||
      (installedChannel === channel && gt(current, channelTarget)));
  /** npm has something newer than this project, and the feed doesn't say so. */
  const missesUpdate =
    isStale && newestPublished !== null && gt(newestPublished, current);
  if (isStale) {
    const source = sources.find(({ url }) => url === firstCore.feedUrl);
    if (source !== undefined) source.status = "stale";
    warnings.push({
      code: "upgrade.feed_stale",
      message: `The update feed announces ${channelTarget}, but npm already has ${newestPublished ?? current}.`,
      nextStep: missesUpdate
        ? "Wait for the feed, or choose that release yourself with --target."
        : "You already have it. The feed catches up after a release.",
    });
  }

  /** The version of one plugin or adapter that goes with a core version. */
  const chooseFor = (
    entry: InventoryPackage,
    core: string,
    minimal: boolean,
  ): Candidate => {
    const published = versionsOf(registry.get(entry.id));
    const [newest] = installedOf(entry).versions;
    const feed = feedOf(entry);
    const issue = (code: string, message: string, nextStep: string) => ({
      code,
      message,
      nextStep,
      plugin: entry.id,
    });
    if (newest === undefined) return NOT_INSTALLED;
    const compatibilityOf = (version: string): Compatibility => {
      const metadata = published[version];
      const stated = feed?.releases[version]?.requiresCore;
      const ranges =
        stated !== undefined
          ? [stated]
          : metadata === undefined
            ? []
            : declaredCoreRanges(metadata);
      if (ranges.length > 0) {
        return ranges.every(range => accepts(range, core))
          ? "compatible"
          : "incompatible";
      }

      // An adapter needs no core of its own. VitNode releases them together.
      return entry.kind === "official" && version === core
        ? "compatible"
        : "unknown";
    };

    // Without a feed, another publisher's versions are not ours to choose.
    const mayMove = entry.kind === "official" || feed !== undefined;
    const channelOf = channelOfVersion(newest) ?? channel;
    const wanted = entry.kind === "official" ? channel : channelOf;
    const limit = feed?.channels[wanted];
    const known = Object.keys(published).filter(
      version =>
        valid(version) !== null &&
        channelOfVersion(version) === wanted &&
        (feed === undefined ||
          Object.hasOwn(feed.releases, version) ||
          (entry.kind === "official" && version === core)) &&
        (limit === undefined ||
          lte(version, limit) ||
          (entry.kind === "official" && version === core)),
    );
    const candidates = [...new Set([newest, ...(mayMove ? known : [])])].filter(
      version => gte(version, newest),
    );
    candidates.sort(byVersion);
    if (!minimal) candidates.reverse();

    const compatible = candidates.filter(
      version => compatibilityOf(version) === "compatible",
    );
    const safe = compatible.find(
      version => isAffected(feed, version) === undefined,
    );
    const source: Candidate["source"] =
      feed !== undefined
        ? "feed"
        : Object.keys(published).length > 0
          ? "registry"
          : "none";
    if (safe !== undefined) {
      const skipped = !minimal && candidates[0] !== safe;

      return {
        compatibility: "compatible",
        problems: [],
        reason:
          safe === newest && installedOf(entry).versions.length === 1
            ? `${safe} already works with core ${core}.`
            : skipped
              ? `The newest release that works with core ${core}. ${candidates[0]} doesn't.`
              : `Works with core ${core}.`,
        source,
        version: safe,
      };
    }

    const advisory = compatible
      .map(version => isAffected(feed, version))
      .find(found => found !== undefined);
    if (advisory !== undefined) {
      return {
        compatibility: "compatible",
        problems: [
          {
            ...issue(
              "upgrade.no_fix",
              `Every release of ${entry.id} that works with core ${core} is affected by ${advisory.id}.`,
              "Read the advisory for a workaround, and check again later.",
            ),
            details: [advisory.url],
          },
        ],
        reason: "No unaffected release is available.",
        source,
        version: null,
      };
    }
    if (compatibilityOf(newest) === "unknown") {
      return {
        compatibility: "unknown",
        problems: [],
        reason:
          entry.kind === "official"
            ? `No release goes with core ${core}, and ${newest} doesn't say which core it needs.`
            : `${newest} doesn't say which core it needs.`,
        source,
        version: newest,
      };
    }

    return {
      compatibility: "incompatible",
      problems: [
        issue(
          "upgrade.plugin_incompatible",
          `No release of ${entry.id} says it works with core ${core}.`,
          entry.kind === "thirdParty"
            ? "Ask its publisher for a compatible release, or replace the plugin first."
            : "Wait for that release, or choose another core version with --target.",
        ),
      ],
      reason: `${newest} needs another version of core.`,
      source,
      version: null,
    };
  };

  const others = packages.filter(({ kind }) => kind !== "core");
  const evaluate = (core: string) => {
    const choices = new Map(
      others.map(entry => [
        entry.id,
        chooseFor(entry, core, request.securityOnly),
      ]),
    );
    const problems = [...choices.values()].flatMap(choice => choice.problems);
    const advisory = isAffected(coreFeed, core);
    if (advisory !== undefined) {
      problems.unshift({
        code:
          request.target === null
            ? "upgrade.no_fix"
            : "upgrade.target_vulnerable",
        details: [advisory.url],
        message: `Core ${core} is affected by ${advisory.id}.`,
        nextStep:
          advisory.fixed === undefined
            ? "No fixed release exists yet. Read the advisory for a workaround."
            : `The advisory is fixed in ${advisory.fixed}. If that version is on another channel, name it with --target.`,
      });
    }

    return { choices, core, problems };
  };

  const releases = Object.keys(coreFeed?.releases ?? {})
    .filter(
      version =>
        channelOfVersion(version) === channel &&
        gt(version, current) &&
        channelTarget !== null &&
        lte(version, channelTarget),
    )
    .sort(byVersion);
  const unpublished = releases.filter(version => !isPublished(version));
  const newer = releases.filter(isPublished);

  let candidates: string[];
  if (request.target !== null) {
    const { target } = request;
    if (gt(current, target)) {
      return stop({
        code: "upgrade.downgrade",
        message: `${target} is older than ${current}, which is installed.`,
        nextStep:
          "VitNode doesn't plan downgrades: migrations only go forward. Restore an earlier commit and its database backup instead.",
      });
    }
    if (!isPublished(target)) {
      return stop({
        code: "upgrade.target_missing",
        message: `npm has no ${target} of ${corePackages.map(({ id }) => id).join(" and ")}.`,
        nextStep: "Check the version number.",
      });
    }
    if (coreFeed !== undefined && !Object.hasOwn(coreFeed.releases, target)) {
      reviews.push({
        code: "upgrade.target_unlisted",
        message: `The update feed doesn't list core ${target}.`,
        nextStep: "Read its release notes, and check that you want it.",
      });
    }
    candidates = [target];
  } else if (request.securityOnly) {
    if (!readable(firstCore)) {
      return stop({
        code: "upgrade.advisories_unknown",
        message:
          "Security updates can't be read, so no version can be called fixed.",
        nextStep: "Fix the problem with the update feed first.",
      });
    }
    // Smallest step first, and none at all when nothing is affected.
    candidates = [current, ...newer];
  } else {
    candidates = newer.length > 0 ? [...newer].reverse() : [current];
  }
  if (unpublished.length > 0) {
    warnings.push({
      code: "upgrade.release_missing",
      details: unpublished,
      message:
        "The update feed lists releases npm doesn't have for every core package.",
      nextStep: "Check again later. They were left out.",
    });
  }

  const evaluated = candidates.map(evaluate);
  const chosen =
    evaluated.find(({ problems }) => problems.length === 0) ?? evaluated[0];
  if (chosen === undefined) throw new Error("No candidate version.");
  blockers.push(...chosen.problems);
  const { core } = chosen;
  const newestTried = request.securityOnly ? null : candidates[0];
  if (
    chosen.problems.length === 0 &&
    newestTried != null &&
    newestTried !== core
  ) {
    warnings.push({
      code: "upgrade.constrained",
      details: evaluated[0]?.problems.map(({ message }) => message),
      message: `Core ${newestTried} is out, but the plan stops at ${core}.`,
      nextStep:
        "Update again when every plugin has a release for the newer core.",
    });
  }
  if (releases.length > 0 && newer.length === 0 && request.target === null) {
    blockers.push({
      code: "upgrade.target_missing",
      details: unpublished,
      message: "The newer releases in the update feed aren't on npm yet.",
      nextStep: "Check again later.",
    });
  }

  const decisions = packages.map((entry): PackageDecision => {
    const installed = installedOf(entry);
    const isCore = entry.kind === "core";
    const feed = feedOf(entry);
    const evaluation = evaluateUpdate({
      channelOverride: entry.kind === "thirdParty" ? null : channel,
      coreVersion: core,
      entry: feed,
      installed,
      isCore,
    });
    const choice = isCore
      ? {
          compatibility: null,
          problems: [],
          reason:
            request.target !== null
              ? "The version you chose."
              : core === current && missesUpdate
                ? "npm has a newer release that the update feed doesn't list yet."
                : core === current
                  ? coreInstalled.versions.length > 1
                    ? "The newest version here. Another one is still installed next to it."
                    : "No newer release on this channel."
                  : request.securityOnly
                    ? "The smallest update without a known advisory."
                    : core === channelTarget
                      ? `The newest release on the ${channel} channel.`
                      : `The newest ${channel} release every plugin works with.`,
          source:
            coreFeed === undefined ? ("registry" as const) : ("feed" as const),
          version: core,
        }
      : (chosen.choices.get(entry.id) ?? NOT_INSTALLED);
    const target = choice.version;
    const changes =
      target !== null &&
      (installed.hasUnknownVersion ||
        installed.versions.some(version => version !== target));
    const blocked =
      choice.problems.length > 0 || (isCore && chosen.problems.length > 0);
    // Nobody announced this package's updates, or the announcement is late.
    const uncertain =
      (isCore &&
        (coreFeed === undefined || missesUpdate) &&
        request.target === null) ||
      (entry.kind === "official" && !readable(entry)) ||
      (entry.kind === "thirdParty" && feed === undefined) ||
      choice.compatibility === "unknown";

    if (!isCore && choice.compatibility === "unknown" && target !== null) {
      reviews.push({
        code: "upgrade.compatibility_unknown",
        message: `${entry.id}: ${choice.reason}`,
        nextStep: `Check with its publisher that it works with core ${core}.`,
        plugin: entry.id,
      });
    }
    if (entry.kind === "thirdParty" && feed === undefined) {
      warnings.push({
        code: "upgrade.updates_unknown",
        message: `${entry.id} has no readable update feed, so its updates and security fixes are unknown.`,
        nextStep: "Check its releases yourself.",
        plugin: entry.id,
      });
    }

    return {
      advisories: evaluation.securityUpdates,
      compatibility: choice.compatibility,
      id: entry.id,
      installed: installed.versions,
      kind: entry.kind,
      latest: evaluation.latest?.version ?? null,
      reason: choice.reason,
      source: choice.source,
      status: blocked
        ? "blocked"
        : changes
          ? "available"
          : uncertain
            ? "unknown"
            : "upToDate",
      target,
    };
  });

  const changed = decisions.filter(({ status }) => status === "available");
  for (const { id, target } of changed) {
    const metadata =
      target === null ? undefined : versionsOf(registry.get(id))[target];
    if (metadata === undefined) continue;
    const { node } = metadata.engines;
    if (node !== undefined && !satisfies(nodeVersion, node)) {
      blockers.push({
        code: "upgrade.node_unsupported",
        details: [`${id} ${String(target)} needs Node.js ${node}.`],
        message: `Node.js ${nodeVersion} is too old or not supported.`,
        nextStep:
          "Update Node.js here, in CI and where the app runs, then create a new plan.",
      });
    }
    if (metadata.deprecated) {
      warnings.push({
        code: "upgrade.release_deprecated",
        message: `${id} ${String(target)} is marked as deprecated on npm.`,
        nextStep: "Read the notice on npm before you go on.",
      });
    }
  }

  const status: DecisionStatus =
    blockers.length > 0
      ? "blocked"
      : changed.length > 0
        ? "available"
        : decisions.some(decision => decision.status === "unknown")
          ? "unknown"
          : "upToDate";

  return {
    ...base,
    blockers: dedupe(blockers),
    core,
    packages: decisions,
    reviews,
    status,
  };
};

const dedupe = (issues: readonly ResultIssue[]): ResultIssue[] => [
  ...new Map(
    issues.map(issue => [`${issue.code}\n${issue.message}`, issue]),
  ).values(),
];
