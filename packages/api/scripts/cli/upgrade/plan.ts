import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { join } from "node:path";
import minVersion from "semver/ranges/min-version.js";
import { z } from "zod";

import type { FileChange } from "../generate/plan";
import type { ResultIssue } from "../json/result";
import type { ProjectInspection } from "../project/context";
import type { Inventory } from "./inventory";
import type { UpgradeOperation } from "./operations";
import type { UpgradeRequest } from "./resolve";
import type { UpgradeAdapters } from "./sources";

import { API_PACKAGE } from "../../../src/framework/plugin-routes/core";
import { UPDATE_CHANNELS } from "../../../src/lib/updates/manifest";
import { ConfigError, UserError } from "../errors";
import { unifiedDiff } from "../generate/diff";
import { GenerationPlan } from "../generate/plan";
import { isOfficialPackage } from "../project/context";
import { LOCKFILES } from "../project/package-manager";
import { findPackageDir, readPackageJson } from "../project/packages";
import { loadSkillCatalog } from "../skills/catalog";
import { assertInsideProject, readSkillsLock } from "../skills/lock-file";
import {
  digestOfText,
  listMigrations,
  migrationsPathOf,
  projectFolders,
  readFingerprints,
} from "./fingerprints";
import { OFFICIAL_GUIDES, resolveGuides } from "./guides";
import { readInventory } from "./inventory";
import { planOperations } from "./operations";
import { editRanges } from "./package-json";
import { readSources, resolveUpgrade } from "./resolve";

export const PLAN_SCHEMA_VERSION = 2;
/**
 * Grows when the same project and releases can lead to another plan. A plan of
 * another planner version is made again, not applied.
 */
export const PLANNER_VERSION = 2;

/** The writers an upgrade knows. A Yarn project gets a plan and no `apply`. */
const WRITERS = ["bun", "npm", "pnpm"] as const;

const MAX_PLAN_BYTES = 5 * 1024 * 1024;

const issueSchema = z.strictObject({
  code: z.string(),
  details: z.array(z.string()).optional(),
  message: z.string(),
  nextStep: z.string().optional(),
  path: z.string().optional(),
  plugin: z.string().optional(),
});

const statusSchema = z.enum(["available", "blocked", "unknown", "upToDate"]);

const digestSchema = z.string().regex(/^sha256-[0-9a-f]{64}$/);

/** Relative, with forward slashes, and never out of the project. */
const pathSchema = z
  .string()
  .max(1024)
  .refine(
    value =>
      value !== "" &&
      !value.startsWith("/") &&
      !/^[a-z]:|\\/i.test(value) &&
      !value.split("/").includes(".."),
    { message: "Expected a path inside the project" },
  );

const planSchema = z.strictObject({
  schemaVersion: z.literal(PLAN_SCHEMA_VERSION),
  planId: digestSchema,
  /** Not part of `planId`: the same plan made twice has one id. */
  createdAt: z.iso.datetime(),
  plannerVersion: z.int().positive(),
  /** The release of the CLI that made the plan. */
  createdBy: z.string().max(64),
  request: z.strictObject({
    channel: z.enum(UPDATE_CHANNELS).nullable(),
    securityOnly: z.boolean(),
    target: z.string().max(256).nullable(),
  }),
  project: z.strictObject({
    mode: z.enum(["apiMonorepo", "onlyApi", "singleApp"]).nullable(),
    name: z.string().nullable(),
    packageManager: z.enum(["bun", "npm", "pnpm", "yarn"]).nullable(),
    workspace: z.boolean(),
  }),
  status: statusSchema,
  channel: z.enum(UPDATE_CHANNELS).nullable(),
  core: z.strictObject({
    current: z.array(z.string()),
    target: z.string().nullable(),
  }),
  sources: z.array(
    z.strictObject({
      detail: z.string().nullable(),
      status: z.enum([
        "disabled",
        "failed",
        "offline",
        "ok",
        "stale",
        "unsupported",
      ]),
      url: z.string(),
    }),
  ),
  packages: z.array(
    z.strictObject({
      advisories: z.array(
        z.strictObject({
          affected: z.string(),
          fixed: z.string().nullable(),
          id: z.string(),
          url: z.string(),
          versions: z.array(z.string()),
        }),
      ),
      compatibility: z
        .enum(["compatible", "incompatible", "unknown"])
        .nullable(),
      id: z.string(),
      installed: z.array(z.string()),
      kind: z.enum(["core", "official", "thirdParty"]),
      latest: z.string().nullable(),
      locations: z.array(
        z.strictObject({
          path: pathSchema,
          version: z.string().nullable(),
        }),
      ),
      reason: z.string(),
      source: z.enum(["feed", "none", "registry"]),
      status: statusSchema,
      target: z.string().nullable(),
    }),
  ),
  operations: z.array(
    z.strictObject({
      field: z.enum([
        "dependencies",
        "devDependencies",
        "optionalDependencies",
        "peerDependencies",
      ]),
      from: z.string(),
      id: z.string(),
      path: pathSchema.refine(value => /(?:^|\/)package\.json$/.test(value)),
      reason: z.string(),
      to: z.string(),
    }),
  ),
  lockfile: z.strictObject({
    path: pathSchema.nullable(),
    /**
     * The package manager writes it. Its new content is known after the
     * install, so a plan never shows a predicted one.
     */
    strategy: z.literal("packageManager"),
  }),
  skills: z.strictObject({
    /** The catalog the project's skills come from, `null` without skills. */
    installedCatalogVersion: z.int().nullable(),
    /** The catalog of the CLI that made the plan. */
    reviewedCatalogVersion: z.int(),
    /** `none`: the project has no skills, and an upgrade adds none. */
    strategy: z.enum(["none", "update"]),
  }),
  migrations: z.strictObject({
    existing: z.array(z.string()),
    path: pathSchema.nullable(),
    review: z.enum(["notApplicable", "required"]),
  }),
  registrations: z.array(
    z.strictObject({
      api: z.string(),
      id: z.string(),
      web: z.string(),
    }),
  ),
  guides: z.strictObject({
    status: z.enum([
      "disabled",
      "failed",
      "missing",
      "notNeeded",
      "offline",
      "ok",
      "unsupported",
    ]),
    url: z.string(),
    /** The format of the guides that were read, `null` when none were. */
    schemaVersion: z.int().nullable(),
    /** The parts of the way nobody reviewed. */
    gaps: z.array(z.strictObject({ from: z.string(), to: z.string() })),
    /** Every change on the way, in order. */
    changes: z.array(
      z.strictObject({
        codemod: z.string().nullable(),
        database: z.enum(["data", "destructive", "none", "schema"]),
        description: z.string(),
        files: z.array(pathSchema),
        id: z.string(),
        leftAlone: z.array(
          z.strictObject({ path: pathSchema, reason: z.string() }),
        ),
        optional: z.boolean(),
        release: z.string(),
        steps: z.array(
          z.strictObject({
            text: z.string(),
            when: z.enum(["after", "before"]),
          }),
        ),
        title: z.string(),
        url: z.string(),
        work: z.enum(["codemod", "nothing", "person"]),
      }),
    ),
    /** What the codemods change, without the version ranges. */
    edits: z.array(
      z.strictObject({ diff: z.array(z.string()), path: pathSchema }),
    ),
  }),
  blockers: z.array(issueSchema),
  reviews: z.array(issueSchema),
  warnings: z.array(issueSchema),
  steps: z.array(
    z.strictObject({
      by: z.enum(["apply", "person", "verify"]),
      id: z.string(),
      title: z.string(),
    }),
  ),
  verification: z.array(z.string()),
  fingerprints: z.array(
    z.strictObject({ digest: digestSchema.nullable(), path: pathSchema }),
  ),
});

export type UpgradePlan = z.infer<typeof planSchema>;

const sortKeys = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (typeof value !== "object" || value === null) return value;

  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, entry]) => [key, sortKeys(entry)]),
  );
};

/** Over everything a reviewer sees except the time and the id itself. */
export const planIdOf = (
  plan: Omit<UpgradePlan, "createdAt" | "planId">,
): string => {
  const { createdAt: _, planId: __, ...content } = plan as UpgradePlan;

  return digestOfText(JSON.stringify(sortKeys(content)));
};

/** `sha256-ab12…` is the id. People compare and type its first 12 digits. */
export const shortPlanId = (planId: string): string =>
  planId.replace(/^sha256-/, "").slice(0, 12);

/** The checks `upgrade verify` runs, in order. A plan can only name these. */
export const VERIFICATION_CHECKS = [
  "versions",
  "lockfile",
  "registrations",
  "codemods",
  "skills",
  "pluginBuilds",
  "pluginValidate",
  "doctor",
  "appBuilds",
  "types",
  "tests",
] as const;

export type VerificationCheck = (typeof VERIFICATION_CHECKS)[number];

const writerBlockers = (inspection: ProjectInspection): ResultIssue[] => {
  const { context, root } = inspection;
  const { lockfiles, packageManager } = context;
  const nested = projectFolders(inspection)
    .filter(folder => folder !== ".")
    .flatMap(folder =>
      LOCKFILES.map(([file]) => `${folder}/${file}`).filter(path =>
        existsSync(join(root, path)),
      ),
    );
  const all = [...lockfiles, ...nested];
  if (packageManager === null) {
    return [
      {
        code: "upgrade.package_manager_unknown",
        details: all,
        message: "VitNode can't tell which package manager this project uses.",
        nextStep:
          "Set packageManager in the root package.json, then create a new plan.",
        path: "package.json",
      },
    ];
  }
  const blockers: ResultIssue[] = [];
  if (!WRITERS.some(writer => writer === packageManager)) {
    blockers.push({
      code: "upgrade.package_manager_unsupported",
      message: `VitNode can't run an upgrade with ${packageManager}.`,
      nextStep: `Make the changes under operations by hand, install with ${packageManager}, then run the checks of the vitnode-upgrade skill.`,
      path: "package.json",
    });
  }
  const [only] = all;
  if (all.length === 1 && nested.length === 1) {
    // The install runs in the root, and writes its lockfile there.
    blockers.push({
      code: "upgrade.lockfile_nested",
      details: nested,
      message: "The project's only lockfile isn't in its root.",
      nextStep: `Install with ${packageManager} in the root, delete the lockfile listed, then create a new plan.`,
      path: nested[0],
    });
  } else if (
    all.length === 1 &&
    only !== undefined &&
    !LOCKFILES.some(
      ([file, manager]) =>
        file === basename(only) && manager === packageManager,
    )
  ) {
    // The install would write a second lockfile that no record could undo.
    blockers.push({
      code: "upgrade.lockfile_foreign",
      details: [only],
      message: `The project uses ${packageManager}, but its lockfile belongs to another package manager.`,
      nextStep: `Set packageManager to the one you use. If that's ${packageManager}, install with it and delete ${only}. Then create a new plan.`,
      path: only,
    });
  }
  if (all.length > 1) {
    blockers.push({
      code: "upgrade.lockfiles_mixed",
      details: all,
      message: "The project has more than one lockfile.",
      nextStep: `Keep the one of ${packageManager} in the root, delete the others, then create a new plan.`,
    });
  }

  return blockers;
};

const stepsOf = (
  plan: Pick<
    UpgradePlan,
    "guides" | "migrations" | "operations" | "reviews" | "skills" | "status"
  >,
  hasLocalPlugins: boolean,
): UpgradePlan["steps"] => {
  if (plan.status !== "available") return [];
  const byPerson = (when: "after" | "before") =>
    plan.guides.changes.flatMap(({ id, release, steps }) =>
      steps
        .filter(step => step.when === when)
        .map((step, index) => ({
          by: "person" as const,
          id: `${id}.${when}.${String(index + 1)}`,
          title: `${step.text} (${release})`,
        })),
    );

  return [
    {
      by: "person" as const,
      id: "review",
      title:
        plan.guides.gaps.length > 0
          ? "Read the release notes of the versions no guide covers, then review this plan."
          : "Review this plan.",
    },
    ...byPerson("before"),
    ...plan.guides.changes
      .filter(({ files }) => files.length > 0)
      .map(({ id, release, title }) => ({
        by: "apply" as const,
        id: `${id}.codemod`,
        title: `${title} (${release})`,
      })),
    {
      by: "apply" as const,
      id: "manifests",
      title: `Change ${plan.operations.length === 1 ? "1 version range" : `${String(plan.operations.length)} version ranges`}.`,
    },
    {
      by: "apply" as const,
      id: "install",
      title:
        "Install with the project's package manager, and check the versions.",
    },
    ...(plan.skills.strategy === "update"
      ? [
          {
            by: "apply" as const,
            id: "skills",
            title: "Update the project skills with the new CLI.",
          },
        ]
      : []),
    ...(hasLocalPlugins
      ? [
          {
            by: "apply" as const,
            id: "plugins",
            title: "Build the project's own plugins.",
          },
        ]
      : []),
    ...byPerson("after"),
    ...(plan.migrations.review === "required"
      ? [
          {
            by: "person" as const,
            id: "migrations",
            title:
              "Generate the migration with vitnode db generate, then review its SQL.",
          },
        ]
      : []),
    {
      by: "verify" as const,
      id: "verify",
      title: "Run vitnode upgrade verify with the new CLI.",
    },
    {
      by: "person" as const,
      id: "deploy",
      title:
        "Deploy through your own pipeline. No upgrade command deploys or changes a database.",
    },
  ];
};

export interface PreparedPlan {
  /** The new text of every file `apply` writes before the install. */
  changes: FileChange[];
  inspection: ProjectInspection;
  inventory: Inventory;
  plan: UpgradePlan;
}

/**
 * What the project can have of a package once the ranges are changed. `apply`
 * checks that VitNode's packages got exactly their target. Anything else may
 * become whatever its new range allows.
 */
const rangesAfter = (
  { context, root }: ProjectInspection,
  operations: readonly UpgradeOperation[],
  id: string,
): string[] => {
  const planned = operations.filter(entry => entry.id === id);
  const edited = new Set(planned.map(({ path }) => path));
  // A repository of a single plugin has no app.
  const folders =
    context.apps.length > 0
      ? context.apps.map(({ path }) => path)
      : context.plugins.flatMap(({ path }) => path ?? []);

  return [
    ...new Set([
      ...planned.flatMap(({ to }) =>
        isOfficialPackage(id) ? (minVersion(to)?.version ?? []) : to,
      ),
      ...folders.flatMap(path => {
        if (planned.length > 0) {
          // Its own entry stays as it is. Without one, it gets an edited copy.
          const manifest = readPackageJson(join(root, path));
          const declares =
            manifest?.dependencies?.[id] ?? manifest?.devDependencies?.[id];
          const file = path === "." ? "package.json" : `${path}/package.json`;
          if (declares === undefined || edited.has(file)) return [];
        }
        const dir = findPackageDir(join(root, path), id);

        return (dir === null ? null : readPackageJson(dir)?.version) ?? [];
      }),
    ]),
  ];
};

/** Puts the new ranges on top of what the codemods changed. */
const planRangeEdits = (
  operations: readonly UpgradeOperation[],
  overlay: GenerationPlan,
): ResultIssue[] =>
  [...new Set(operations.map(({ path }) => path))].flatMap(path => {
    const edits = operations.filter(entry => entry.path === path);
    try {
      overlay.update(
        path,
        editRanges(path, overlay.read(path) ?? "", edits),
        [...new Set(edits.map(({ id }) => id))].join(", "),
      );
    } catch (error) {
      if (!(error instanceof ConfigError)) throw error;

      return [
        {
          code: "upgrade.steps_conflict",
          message: `Two steps of this plan change the same version in ${path}.`,
          nextStep: "Make these changes by hand, one release at a time.",
          path,
        },
      ];
    }

    return [];
  });

/** A linked folder or file would take the edit out of the project. */
const unsafePaths = (
  root: string,
  changes: readonly FileChange[],
): ResultIssue[] =>
  changes.flatMap(({ path }) => {
    try {
      assertInsideProject(root, path);
    } catch (error) {
      if (!(error instanceof ConfigError)) throw error;

      return [
        {
          code: "upgrade.unsafe_path",
          message: `${path} is behind a symbolic link that leaves the project.`,
          nextStep:
            "Replace the link with a real folder or file, then create a new plan.",
          path,
        },
      ];
    }

    return [];
  });

/** Makes a plan from the project as it is. Writes nothing. */
export const createPlan = async ({
  adapters,
  inspection,
  request,
  version,
}: {
  adapters: UpgradeAdapters;
  inspection: ProjectInspection;
  request: UpgradeRequest;
  version: string;
}): Promise<PreparedPlan> => {
  const { context, root } = inspection;
  // Before the network: a file edited meanwhile then makes the plan stale.
  const fingerprints = readFingerprints(inspection);
  const inventory = readInventory(inspection);
  const answers = await readSources(inventory, adapters);
  const resolution = resolveUpgrade({
    ...answers,
    inventory,
    nodeVersion: adapters.nodeVersion,
    request,
  });
  const moves = resolution.packages.some(
    ({ status }) => status === "available",
  );
  const edits = planOperations({
    inventory,
    registry: answers.registry,
    resolution,
    root,
  });
  const migrationsPath = migrationsPathOf(inspection);
  const overlay = new GenerationPlan(root);
  const guides = resolveGuides({
    codemods: adapters.codemods,
    hasDatabase: migrationsPath !== null,
    inspection,
    nodeVersion: adapters.nodeVersion,
    overlay,
    packages: resolution.packages,
    rangesAfter: id => rangesAfter(inspection, edits.operations, id),
    result:
      inventory.updates.enabled !== true
        ? "disabled"
        : moves
          ? await adapters.guides(OFFICIAL_GUIDES)
          : { status: "missing" },
  });
  const codeEdits = overlay.changes();
  const conflicts = planRangeEdits(edits.operations, overlay);
  const blockers = [
    ...resolution.blockers,
    ...guides.blockers,
    ...conflicts,
    ...unsafePaths(root, overlay.changes()),
    ...(moves ? [...edits.blockers, ...writerBlockers(inspection)] : []),
  ];
  const status = blockers.length > 0 ? "blocked" : resolution.status;
  const lock = readSkillsLock(root);
  const [lockfile] = context.lockfiles;
  const warnings = [
    ...inspection.warnings,
    ...resolution.warnings,
    ...guides.warnings,
  ];
  if (moves && lockfile === undefined) {
    warnings.push({
      code: "upgrade.lockfile_missing",
      message:
        "The project has no lockfile, so the earlier dependency versions can't be restored exactly.",
      nextStep: "Commit a lockfile before the upgrade.",
    });
  }

  const parts = {
    guides: {
      ...guides.path,
      edits: codeEdits.map(({ after, before, path }) => ({
        diff: unifiedDiff(path, before, after),
        path,
      })),
    },
    migrations: {
      existing: listMigrations(root, migrationsPath),
      path: migrationsPath,
      review:
        moves && migrationsPath !== null
          ? ("required" as const)
          : ("notApplicable" as const),
    },
    operations: edits.operations as UpgradePlan["operations"],
    reviews: [...guides.reviews, ...resolution.reviews].map(plainIssue),
    skills: {
      installedCatalogVersion: lock?.catalogVersion ?? null,
      reviewedCatalogVersion: loadSkillCatalog().version,
      strategy: lock === null ? ("none" as const) : ("update" as const),
    },
    status,
  };
  const content: Omit<UpgradePlan, "createdAt" | "planId"> = {
    schemaVersion: PLAN_SCHEMA_VERSION,
    plannerVersion: PLANNER_VERSION,
    createdBy: version,
    request,
    project: {
      mode: context.mode,
      name: readPackageJson(root)?.name ?? null,
      packageManager: context.packageManager,
      workspace: context.workspace,
    },
    channel: resolution.channel,
    core: {
      current:
        resolution.packages.find(({ id }) => id === API_PACKAGE)?.installed ??
        [],
      target: resolution.core,
    },
    sources: resolution.sources,
    packages: resolution.packages.map(decision => ({
      ...decision,
      locations: (
        inventory.packages.find(({ id }) => id === decision.id)?.installed ?? []
      ).map(({ path, version: installed }) => ({ path, version: installed })),
    })),
    lockfile: { path: lockfile ?? null, strategy: "packageManager" },
    registrations: context.plugins.map(({ id, registered }) => ({
      api: registered.api,
      id,
      web: registered.web,
    })),
    blockers: blockers.map(plainIssue),
    warnings: warnings.map(plainIssue),
    steps: stepsOf(
      parts,
      context.plugins.some(({ source }) => source === "workspace"),
    ),
    verification: status === "available" ? [...VERIFICATION_CHECKS] : [],
    fingerprints: [
      ...fingerprints,
      // Files only a codemod reads. The rest was read before the network.
      ...codeEdits
        .filter(({ path }) => fingerprints.every(entry => entry.path !== path))
        .map(({ before, path }) => ({
          digest: digestOfText(before ?? ""),
          path,
        })),
    ],
    ...parts,
  };

  return {
    changes: overlay.changes(),
    inspection,
    inventory,
    plan: planSchema.parse({
      ...content,
      createdAt: adapters.now().toISOString(),
      planId: planIdOf(content),
    }),
  };
};

const plainIssue = ({
  details,
  ...issue
}: ResultIssue): UpgradePlan["blockers"][number] => ({
  ...issue,
  ...(details === undefined ? {} : { details: [...details] }),
});

const NOT_A_PLAN = "Create a new plan with vitnode upgrade plan --out.";

/**
 * Reads a plan file as data. Nothing in it is run or trusted: `apply` makes
 * the plan again from the project and compares the two.
 */
export const readPlanFile = (file: string): UpgradePlan => {
  const shown = basename(file);
  const stats = statSync(file, { throwIfNoEntry: false });
  if (stats?.isFile() !== true) {
    throw new UserError(`There is no plan at ${shown}.`, {
      code: "upgrade.plan_missing",
      hint: NOT_A_PLAN,
    });
  }
  let raw: unknown = null;
  if (stats.size <= MAX_PLAN_BYTES) {
    try {
      raw = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      // Reported below, with every other file that is not a plan.
    }
  }
  const { plannerVersion, schemaVersion } = (raw ?? {}) as {
    plannerVersion?: unknown;
    schemaVersion?: unknown;
  };
  if (
    typeof schemaVersion === "number" &&
    typeof plannerVersion === "number" &&
    (schemaVersion !== PLAN_SCHEMA_VERSION ||
      plannerVersion !== PLANNER_VERSION)
  ) {
    throw new ConfigError(`${shown} was made by another version of the CLI.`, {
      code: "upgrade.plan_version",
      hint: NOT_A_PLAN,
    });
  }
  const parsed = planSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ConfigError(`${shown} isn't a valid upgrade plan.`, {
      code: "upgrade.plan_invalid",
      details: parsed.error.issues
        .slice(0, 5)
        .map(({ message, path }) => `${path.join(".") || "file"}: ${message}`),
      hint: NOT_A_PLAN,
    });
  }
  if (planIdOf(parsed.data) !== parsed.data.planId) {
    throw new ConfigError(`${shown} was edited after it was made.`, {
      code: "upgrade.plan_edited",
      hint: `A plan is only a record of what was reviewed. ${NOT_A_PLAN}`,
    });
  }

  return parsed.data;
};

/** Writes the plan. Replaces an earlier plan, and no other file. */
export const writePlanFile = (file: string, plan: UpgradePlan): void => {
  const shown = basename(file);
  if (existsSync(file)) {
    let previous: unknown = null;
    try {
      previous = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      // Not a plan.
    }
    const { planId, plannerVersion } = (previous ?? {}) as {
      planId?: unknown;
      plannerVersion?: unknown;
    };
    if (typeof planId !== "string" || typeof plannerVersion !== "number") {
      throw new UserError(`${shown} exists and isn't an upgrade plan.`, {
        code: "upgrade.out_exists",
        hint: "Choose another name for --out.",
      });
    }
  }
  try {
    writeFileSync(file, `${JSON.stringify(plan, null, 2)}\n`, "utf8");
  } catch (error) {
    throw new UserError(`${shown} can't be written.`, {
      cause: error,
      code: "upgrade.out_unwritable",
      hint: "Check that the folder exists and that you may write to it.",
    });
  }
};
