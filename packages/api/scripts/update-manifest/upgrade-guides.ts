import compare from "semver/functions/compare.js";
import gt from "semver/functions/gt.js";
import gte from "semver/functions/gte.js";
import lte from "semver/functions/lte.js";
import intersects from "semver/ranges/intersects.js";
import { z } from "zod";

import type { UpdateManifest } from "../../src/lib/updates/manifest";

import {
  channelOfVersion,
  isPackageId,
  isStrictVersion,
  isVersionRange,
} from "../../src/lib/updates/manifest";
import { isHttpsUrl } from "../../src/lib/updates/source-url";

/**
 * What a VitNode release asks of the projects that upgrade to it, published as
 * `upgrade-guides.v1.json` next to `updates.json`. A file of its own, because
 * readers of `updates.json` reject every key they don't know.
 */

export const UPGRADE_GUIDES_SCHEMA_VERSION = 1;
export const UPGRADE_GUIDES_FILE = "upgrade-guides.v1.json";

const MAX_CHANGES = 2000;
const MAX_REVIEWED = 2000;

/** Shown in a terminal, so it can't hold escape sequences or line breaks. */
const isPlain = (value: string) => !/\p{Cc}/u.test(value);

const text = (max: number) =>
  z.string().trim().min(1).max(max).refine(isPlain, {
    message: "Expected one line of plain text",
  });

const changeId = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,98}[a-z0-9])?$/, {
  message: "Expected lowercase letters, digits and '-' (max 100)",
});

const version = z
  .string()
  .max(256)
  .refine(isStrictVersion, { message: "Expected a SemVer version" });

const range = z
  .string()
  .refine(isVersionRange, { message: "Expected a SemVer range" });

const packageId = z
  .string()
  .refine(isPackageId, { message: "Expected an npm package name" });

export const upgradeChangeSchema = z
  .strictObject({
    /** Never reused and never renamed: plans and reruns match by it. */
    id: changeId,
    /** The first release with the change. */
    release: version,
    /** Projects without any of these packages skip the change. */
    packages: z.array(packageId).min(1).max(50),
    /** The installed versions it matters for. Default: all older ones. */
    appliesFrom: range.optional(),
    /** The targets it matters for. Default: `release` and all newer ones. */
    appliesTo: range.optional(),
    /** Changes that have to be handled before this one. */
    after: z.array(changeId).max(50).default([]),
    /** A cleanup. The project also works without it. */
    optional: z.boolean().default(false),
    title: text(200),
    description: text(2000),
    url: z.string().refine(value => isHttpsUrl(value) && isPlain(value), {
      message: "Expected an https:// URL",
    }),
    requires: z
      .strictObject({
        node: range.optional(),
        packages: z.record(packageId, range).default({}),
      })
      .optional(),
    /** What the release's migration does to a database that has data. */
    database: z.enum(["none", "schema", "data", "destructive"]).default("none"),
    /** What only a person can do, before or after the packages change. */
    steps: z
      .array(
        z.strictObject({ text: text(1000), when: z.enum(["before", "after"]) }),
      )
      .max(20)
      .default([]),
    /** The id of a transform the CLI ships. Never code, a path or a URL. */
    codemod: changeId.optional(),
  })
  .superRefine((change, ctx) => {
    const issue = (path: string, message: string) => {
      ctx.addIssue({ code: "custom", message, path: [path] });
    };
    const options = { includePrerelease: true };
    if (
      change.appliesFrom !== undefined &&
      isVersionRange(change.appliesFrom) &&
      isStrictVersion(change.release) &&
      !intersects(change.appliesFrom, `<${change.release}`, options)
    ) {
      issue("appliesFrom", `No version before ${change.release} is in it`);
    }
    if (
      change.appliesTo !== undefined &&
      isVersionRange(change.appliesTo) &&
      isStrictVersion(change.release) &&
      !intersects(change.appliesTo, `>=${change.release}`, options)
    ) {
      issue("appliesTo", `Neither ${change.release} nor a later one is in it`);
    }
    if (new Set(change.packages).size !== change.packages.length) {
      issue("packages", "A package is listed twice");
    }
    if (change.optional) {
      if (change.database !== "none" || change.requires !== undefined) {
        issue("optional", "A change with requirements can't be optional");
      }
    } else if (
      change.codemod === undefined &&
      change.steps.length === 0 &&
      change.requires === undefined &&
      change.database === "none"
    ) {
      issue("steps", "A required change has to say what to do");
    }
  });

export type UpgradeChange = z.infer<typeof upgradeChangeSchema>;

const reviewedSchema = z
  .strictObject({ from: version, to: version })
  .refine(
    ({ from, to }) =>
      !isStrictVersion(from) || !isStrictVersion(to) || gt(to, from),
    { message: "`to` has to be newer than `from`" },
  );

/** The ids on a cycle of `after`, or `null`. */
const findCycle = (changes: readonly UpgradeChange[]): null | string[] => {
  const byId = new Map(changes.map(change => [change.id, change]));
  const finished = new Set<string>();
  const visit = (id: string, trail: readonly string[]): null | string[] => {
    if (finished.has(id)) return null;
    const start = trail.indexOf(id);
    if (start !== -1) return [...trail.slice(start), id];
    for (const next of byId.get(id)?.after ?? []) {
      const cycle = visit(next, [...trail, id]);
      if (cycle !== null) return cycle;
    }
    finished.add(id);

    return null;
  };
  for (const { id } of changes) {
    const cycle = visit(id, []);
    if (cycle !== null) return cycle;
  }

  return null;
};

export const upgradeGuidesSchema = z
  .strictObject({
    schemaVersion: z.literal(UPGRADE_GUIDES_SCHEMA_VERSION),
    /**
     * Someone went through every release after `from`, up to and including
     * `to`, and listed what it asks for. A span without changes means there is
     * nothing to do. A release in no span wasn't reviewed.
     */
    reviewed: z.array(reviewedSchema).max(MAX_REVIEWED),
    changes: z.array(upgradeChangeSchema).max(MAX_CHANGES),
  })
  .superRefine(({ changes, reviewed }, ctx) => {
    const issue = (path: (number | string)[], message: string) => {
      ctx.addIssue({ code: "custom", message, path });
    };
    const byId = new Map<string, UpgradeChange>();
    changes.forEach((change, index) => {
      if (byId.has(change.id)) {
        issue(["changes", index, "id"], `"${change.id}" is listed twice`);
      }
      byId.set(change.id, change);
    });
    changes.forEach(({ after, id, release }, index) => {
      for (const other of after) {
        const needed = byId.get(other);
        if (needed === undefined) {
          issue(["changes", index, "after"], `"${other}" isn't in the file`);
        } else if (gt(needed.release, release)) {
          issue(
            ["changes", index, "after"],
            `"${other}" ships in ${needed.release}, after "${id}"`,
          );
        }
      }
    });
    const cycle = findCycle(changes);
    if (cycle !== null) {
      issue(["changes"], `These wait for each other: ${cycle.join(" → ")}`);
    }
    const spans = reviewed.map(({ from, to }) => `${from} ${to}`);
    spans.forEach((span, index) => {
      if (spans.indexOf(span) !== index) {
        issue(["reviewed", index], "This span is listed twice");
      }
    });
  });

export type UpgradeGuides = z.infer<typeof upgradeGuidesSchema>;

export type UpgradeGuidesParseResult =
  | { error: string; ok: false; reason: "invalid" | "unsupported_schema" }
  | { guides: UpgradeGuides; ok: true };

/**
 * Validates a catalog. One that isn't understood in full is refused in full:
 * the part this version can't read may be the part that matters.
 */
export const parseUpgradeGuides = (
  value: unknown,
): UpgradeGuidesParseResult => {
  const schemaVersion = (value as null | { schemaVersion?: unknown })
    ?.schemaVersion;
  if (schemaVersion !== UPGRADE_GUIDES_SCHEMA_VERSION) {
    return typeof schemaVersion === "number"
      ? {
          error: `Format ${String(schemaVersion)} is not the format ${String(UPGRADE_GUIDES_SCHEMA_VERSION)} this version reads`,
          ok: false,
          reason: "unsupported_schema",
        }
      : { error: "schemaVersion is missing", ok: false, reason: "invalid" };
  }
  const parsed = upgradeGuidesSchema.safeParse(value);

  return parsed.success
    ? { guides: parsed.data, ok: true }
    : {
        error: parsed.error.issues
          .slice(0, 5)
          .map(({ message, path }) =>
            path.length === 0 ? message : `${path.join(".")}: ${message}`,
          )
          .join("; "),
        ok: false,
        reason: "invalid",
      };
};

const ERROR_PREFIX = "[upgrade guides]";

const parseText = (name: string, content: string): UpgradeGuides => {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch {
    throw new Error(`${ERROR_PREFIX} ${name} is not JSON.`);
  }
  const parsed = parseUpgradeGuides(value);
  if (!parsed.ok) {
    throw new Error(`${ERROR_PREFIX} ${name} is invalid: ${parsed.error}`);
  }

  return parsed.guides;
};

/** Where a guide may send people. Checked when it's written, not when it's read. */
const GUIDE_LINKS = [
  "https://vitnode.com/",
  "https://github.com/aXenDeveloper/vitnode/",
];

/**
 * Reads the maintained source file and holds it to more than its readers do:
 * links stay on VitNode's own pages, and every codemod exists.
 */
export const parseUpgradeGuidesSource = (
  content: string,
  knownCodemods: readonly string[],
): UpgradeGuides => {
  const guides = parseText("The source file", content);
  for (const { codemod, id, url } of guides.changes) {
    if (!GUIDE_LINKS.some(link => url.startsWith(link))) {
      throw new Error(
        `${ERROR_PREFIX} "${id}" links to ${url}. Expected a page under ${GUIDE_LINKS.join(" or ")}.`,
      );
    }
    if (codemod !== undefined && !knownCodemods.includes(codemod)) {
      throw new Error(
        `${ERROR_PREFIX} "${id}" names the codemod "${codemod}", which this repository doesn't have.`,
      );
    }
  }

  return guides;
};

/** Reads the published file, or starts a new one. An invalid one stops the run. */
export const readPublishedGuides = (content: null | string): UpgradeGuides =>
  content === null || content.trim() === ""
    ? {
        changes: [],
        reviewed: [],
        schemaVersion: UPGRADE_GUIDES_SCHEMA_VERSION,
      }
    : parseText(`The published ${UPGRADE_GUIDES_FILE}`, content);

/** Whether core published `value`, or a later version, on its own channel. */
const isReleased = (manifest: UpdateManifest, value: string): boolean => {
  const channel = channelOfVersion(value);
  const newest =
    channel === null
      ? undefined
      : manifest.packages["@vitnode/core"]?.channels[channel];

  return newest !== undefined && lte(value, newest);
};

/**
 * Adds the maintained entries to the published ones.
 *
 * - An entry of a release that isn't out yet is held back, so nobody plans
 *   with a guide that can still change.
 * - An entry both have is replaced with the maintained one.
 * - An entry only the published file has stays: another branch released it.
 */
export const mergeUpgradeGuides = (
  published: UpgradeGuides,
  source: UpgradeGuides,
  manifest: UpdateManifest,
): { guides: UpgradeGuides; heldBack: string[] } => {
  const changes = new Map(published.changes.map(entry => [entry.id, entry]));
  const reviewed = new Map(
    published.reviewed.map(entry => [`${entry.from} ${entry.to}`, entry]),
  );
  const heldBack: string[] = [];
  for (const entry of source.changes) {
    if (isReleased(manifest, entry.release)) changes.set(entry.id, entry);
    else heldBack.push(`${entry.id} (${entry.release})`);
  }
  for (const entry of source.reviewed) {
    if (isReleased(manifest, entry.to)) {
      reviewed.set(`${entry.from} ${entry.to}`, entry);
    } else heldBack.push(`review of ${entry.from} to ${entry.to}`);
  }

  return {
    guides: parseText(
      "The merged file",
      JSON.stringify({
        changes: [...changes.values()],
        reviewed: [...reviewed.values()],
        schemaVersion: UPGRADE_GUIDES_SCHEMA_VERSION,
      }),
    ),
    heldBack,
  };
};

/** Fixed order, so a rerun that changes nothing writes the same bytes. */
export const serializeUpgradeGuides = ({
  changes,
  reviewed,
  schemaVersion,
}: UpgradeGuides): string =>
  `${JSON.stringify(
    {
      schemaVersion,
      reviewed: [...reviewed]
        .sort((a, b) => compare(a.to, b.to) || compare(a.from, b.from))
        .map(({ from, to }) => ({ from, to })),
      changes: [...changes]
        .sort((a, b) => compare(a.release, b.release) || (a.id < b.id ? -1 : 1))
        .map(change => upgradeChangeSchema.parse(change)),
    },
    null,
    2,
  )}\n`;

/** The parts between two versions that no review covers, oldest first. */
export const findReviewGaps = (
  { reviewed }: Pick<UpgradeGuides, "reviewed">,
  from: string,
  to: string,
): { from: string; to: string }[] => {
  const gaps: { from: string; to: string }[] = [];
  const spans = [...reviewed].sort((a, b) => compare(a.from, b.from));
  let at = from;
  for (const span of spans) {
    if (gte(at, to)) break;
    if (lte(span.to, at)) continue;
    if (gte(span.from, to)) break;
    if (gt(span.from, at)) gaps.push({ from: at, to: span.from });
    at = span.to;
  }
  if (gt(to, at)) gaps.push({ from: at, to });

  return gaps;
};
