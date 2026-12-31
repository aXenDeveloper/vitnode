import compare from "semver/functions/compare.js";
import gt from "semver/functions/gt.js";
import lt from "semver/functions/lt.js";
import satisfies from "semver/functions/satisfies.js";
import subset from "semver/ranges/subset.js";

import type {
  UpgradeChange,
  UpgradeGuides,
} from "../../update-manifest/upgrade-guides";
import type { GenerationPlan } from "../generate/plan";
import type { ResultIssue } from "../json/result";
import type { ProjectInspection } from "../project/context";
import type { Codemod } from "./codemods";
import type { PackageDecision } from "./resolve";
import type { GuidesResult } from "./sources";

import { versionInRange } from "../../../src/lib/updates/manifest";
import {
  findReviewGaps,
  UPGRADE_GUIDES_FILE,
} from "../../update-manifest/upgrade-guides";
import { ConfigError } from "../errors";
import { findCodemod, pendingFiles, previewCodemod } from "./codemods";
import { OFFICIAL_FEED } from "./inventory";

/** Published next to the feed. Only VitNode's own packages have guides. */
export const OFFICIAL_GUIDES = new URL(UPGRADE_GUIDES_FILE, OFFICIAL_FEED).href;

/**
 * - `codemod`: the CLI rewrites the files the plan shows.
 * - `person`: somebody has to do the listed steps, review a migration, or look
 *   at the project.
 * - `nothing`: this project has nothing the change is about.
 */
export type ChangeWork = "codemod" | "nothing" | "person";

export interface GuideChange {
  codemod: null | string;
  database: UpgradeChange["database"];
  description: string;
  files: string[];
  id: string;
  leftAlone: { path: string; reason: string }[];
  optional: boolean;
  release: string;
  steps: UpgradeChange["steps"];
  title: string;
  url: string;
  work: ChangeWork;
}

export type GuidesStatus =
  | "disabled"
  | "failed"
  | "missing"
  | "notNeeded"
  | "offline"
  | "ok"
  | "unsupported";

export interface GuidePath {
  /** Every change on the way, in the order it has to be handled. */
  changes: GuideChange[];
  /** The parts of the way nobody reviewed. */
  gaps: { from: string; to: string }[];
  schemaVersion: null | number;
  status: GuidesStatus;
  url: string;
}

export interface ResolvedGuides {
  blockers: ResultIssue[];
  path: GuidePath;
  reviews: ResultIssue[];
  warnings: ResultIssue[];
}

/** `after` first, then by release. The catalog has no cycles. */
const inOrder = (changes: readonly UpgradeChange[]): UpgradeChange[] => {
  const byId = new Map(changes.map(change => [change.id, change]));
  const ordered = new Set<UpgradeChange>();
  const add = (change: UpgradeChange) => {
    if (ordered.has(change)) return;
    for (const id of change.after) {
      const needed = byId.get(id);
      if (needed !== undefined) add(needed);
    }
    ordered.add(change);
  };
  for (const change of [...changes].sort(
    (a, b) => compare(a.release, b.release) || (a.id < b.id ? -1 : 1),
  )) {
    add(change);
  }

  return [...ordered];
};

/** Whether the change lies between an installed version and its target. */
const isOnTheWay = (
  change: UpgradeChange,
  packages: readonly PackageDecision[],
): boolean =>
  packages.some(({ id, installed, target }) => {
    if (target === null || !change.packages.includes(id)) return false;
    if (gt(change.release, target)) return false;
    if (!versionInRange(target, change.appliesTo ?? "*")) return false;
    // A cleanup is worth offering as long as the old form is there.
    if (change.optional && change.codemod !== undefined) return true;

    return installed.some(
      version =>
        lt(version, change.release) &&
        versionInRange(version, change.appliesFrom ?? "*"),
    );
  });

const NEWER_CLI = (target: string) =>
  `Install @vitnode/api@${target} in an empty folder outside the project, and make the plan with that CLI. See https://vitnode.com/docs/dev/updates/upgrade#upgrade-an-older-project.`;

const RELEASES = "https://github.com/aXenDeveloper/vitnode/releases";

/**
 * Finds what the guides ask of this project between the installed versions
 * and the plan's targets, and runs the codemods on `overlay`.
 *
 * A gap, an unreadable file or an unknown step never counts as "nothing to
 * do": it becomes a blocker, or something a person has to review.
 */
export const resolveGuides = ({
  codemods,
  inspection,
  hasDatabase,
  nodeVersion,
  overlay,
  packages,
  rangesAfter,
  result,
}: {
  codemods: readonly Codemod[];
  hasDatabase: boolean;
  inspection: ProjectInspection;
  nodeVersion: string;
  overlay: GenerationPlan;
  packages: readonly PackageDecision[];
  /** What the project may have of a package once the plan is applied. */
  rangesAfter: (id: string) => string[];
  result: "disabled" | GuidesResult;
}): ResolvedGuides => {
  const blockers: ResultIssue[] = [];
  const reviews: ResultIssue[] = [];
  const warnings: ResultIssue[] = [];
  const own = packages.filter(({ kind }) => kind !== "thirdParty");
  const moving = own.filter(({ status }) => status === "available");
  const from = moving
    .flatMap(({ installed }) => installed)
    .sort((a, b) => compare(a, b))[0];
  const to = moving
    .flatMap(({ target }) => (target === null ? [] : [target]))
    .sort((a, b) => compare(a, b))
    .at(-1);
  const status = result === "disabled" ? result : result.status;
  const path: GuidePath = {
    changes: [],
    gaps: [],
    schemaVersion: null,
    status,
    url: OFFICIAL_GUIDES,
  };
  const done = { blockers, path, reviews, warnings };

  const others = packages.filter(
    ({ kind, status: decided }) =>
      kind === "thirdParty" && decided === "available",
  );
  if (others.length > 0) {
    reviews.push({
      code: "upgrade.plugin_release_notes",
      details: others.map(
        ({ id, installed, target }) =>
          `${id}: ${installed.join(", ")} to ${String(target)}`,
      ),
      message:
        "VitNode's guides don't cover plugins of other publishers, so someone has to read their release notes.",
    });
  }
  if (from === undefined || to === undefined) {
    return { ...done, path: { ...path, status: "notNeeded" } };
  }

  if (result !== "disabled" && result.status === "unsupported") {
    blockers.push({
      code: "upgrade.guides_unsupported",
      details: [OFFICIAL_GUIDES, result.detail],
      message:
        "This CLI can't read the upgrade guides, so it can't tell what the new version asks for.",
      nextStep: NEWER_CLI(to),
    });

    return done;
  }

  const guides: Pick<UpgradeGuides, "changes" | "reviewed"> =
    result !== "disabled" && result.status === "ok"
      ? result.guides
      : { changes: [], reviewed: [] };
  if (result !== "disabled" && result.status === "ok") {
    path.schemaVersion = result.guides.schemaVersion;
  }
  path.gaps = findReviewGaps(guides, from, to);

  const resolveChange = (change: UpgradeChange): GuideChange | null => {
    const entry: GuideChange = {
      codemod: change.codemod ?? null,
      database: hasDatabase ? change.database : "none",
      description: change.description,
      files: [],
      id: change.id,
      leftAlone: [],
      optional: change.optional,
      release: change.release,
      steps: change.steps,
      title: change.title,
      url: change.url,
      work: change.steps.length > 0 ? "person" : "nothing",
    };
    const about = `${change.title} (${change.release})`;

    if (change.codemod !== undefined) {
      const codemod = findCodemod(change.codemod, to, codemods);
      if (codemod === null) {
        if (change.optional) {
          warnings.push({
            code: "upgrade.codemod_unknown",
            message: `${about}: this CLI doesn't have the cleanup, so it was left out.`,
            nextStep: change.url,
          });

          return null;
        }
        blockers.push({
          code: "upgrade.codemod_unknown",
          details: [change.codemod, change.url],
          message: `${about} needs a code change this CLI doesn't know.`,
          nextStep: NEWER_CLI(to),
        });

        return { ...entry, work: "person" };
      }
      try {
        Object.assign(entry, previewCodemod(codemod, inspection, overlay));
      } catch (error) {
        if (!(error instanceof ConfigError)) throw error;
        blockers.push({
          code: "upgrade.codemod_failed",
          details: [error.message, ...error.details],
          message: `${about}: the code change can't read a file.`,
          nextStep: "Fix that file, then create a new plan.",
        });
      }
      if (entry.files.length > 0) entry.work = "codemod";
      if (change.optional && entry.files.length === 0) return null;
    }

    const { node, packages: needed = {} } = change.requires ?? {};
    if (node !== undefined && !satisfies(nodeVersion, node)) {
      blockers.push({
        code: "upgrade.node_unsupported",
        details: [`${about} needs Node.js ${node}.`],
        message: `Node.js ${nodeVersion} is too old or not supported.`,
        nextStep:
          "Update Node.js here, in CI and where the app runs, then create a new plan.",
      });
    }
    for (const [id, wanted] of Object.entries(needed)) {
      const found = rangesAfter(id);
      if (
        found.length > 0 &&
        found.every(range => subset(range, wanted, { includePrerelease: true }))
      ) {
        continue;
      }
      blockers.push({
        code: "upgrade.package_required",
        details: [
          `${id}: ${found.length === 0 ? "not installed" : found.join(", ")}`,
        ],
        message: `${about} needs ${id} ${wanted}.`,
        nextStep: `Install that version of ${id}, then create a new plan.`,
      });
    }

    if (!change.optional && change.steps.length > 0) {
      reviews.push({
        code: "upgrade.manual_step",
        details: change.steps.map(({ text, when }) =>
          when === "before" ? `Before you apply: ${text}` : `After: ${text}`,
        ),
        message: about,
        nextStep: change.url,
      });
    }
    if (entry.leftAlone.length > 0) {
      const issue = {
        code: "upgrade.codemod_unsure",
        details: entry.leftAlone.map(
          ({ path: file, reason }) => `${file}: ${reason}`,
        ),
        message: `${about}: some places were left as they are.`,
        nextStep: `Look at them yourself. ${change.url}`,
      };
      if (change.optional) warnings.push(issue);
      else {
        reviews.push(issue);
        entry.work = "person";
      }
    }
    if (entry.database !== "none") {
      if (entry.work === "nothing") entry.work = "person";
      reviews.push({
        code: "upgrade.database_change",
        details: [change.description],
        message: `${about} ${DATABASE_IMPACT[entry.database]}`,
        nextStep: `Review the SQL and rehearse it on a copy. ${change.url}`,
      });
    }

    return entry;
  };

  for (const change of inOrder(
    guides.changes.filter(entry => isOnTheWay(entry, own)),
  )) {
    const resolved = resolveChange(change);
    if (resolved !== null) path.changes.push(resolved);
  }

  // A later codemod must not bring back what an earlier one replaced.
  for (const { codemod: id, title } of path.changes) {
    const codemod = id === null ? null : findCodemod(id, to, codemods);
    if (codemod === null) continue;
    const pending = pendingFiles(codemod, inspection, overlay);
    if (pending.length === 0) continue;
    blockers.push({
      code: "upgrade.codemod_conflict",
      details: pending,
      message: `"${title}" doesn't hold after the other code changes.`,
      nextStep: "Make these changes by hand, one release at a time.",
    });
  }

  if (path.gaps.length > 0) {
    reviews.unshift({
      code: "upgrade.release_notes",
      details: path.gaps.map(gap => `${gap.from} to ${gap.to}`),
      message: `${GAP_REASON[status] ?? "No reviewed guide covers these releases"}, so someone has to read their release notes.`,
      nextStep: `Read them at ${RELEASES}.`,
    });
  }

  return done;
};

const DATABASE_IMPACT: Record<
  Exclude<UpgradeChange["database"], "none">,
  string
> = {
  data: "changes existing data.",
  destructive: "deletes data.",
  schema: "changes the database schema.",
};

const GAP_REASON: Partial<Record<GuidesStatus, string>> = {
  disabled: "Update checks are off, so the upgrade guides weren't read",
  failed: "The upgrade guides can't be read",
  missing: "VitNode hasn't published upgrade guides yet",
  offline: "The upgrade guides can't be reached",
};
