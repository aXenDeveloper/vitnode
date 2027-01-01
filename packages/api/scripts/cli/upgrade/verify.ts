import { existsSync } from "node:fs";
import { join } from "node:path";

import type { CommandContext } from "../context";
import type { ProjectInspection } from "../project/context";
import type { UpgradePlan, VerificationCheck } from "./plan";
import type { UpgradeAdapters } from "./sources";

import { errorMessage } from "../errors";
import { inspectProject } from "../project/context";
import { LOCKFILES } from "../project/package-manager";
import {
  findPackageDir,
  readPackageJson,
  resolveBin,
} from "../project/packages";
import { versionMismatches } from "./apply";
import { findCodemod, pendingFiles } from "./codemods";
import {
  listMigrations,
  migrationsPathOf,
  projectFolders,
} from "./fingerprints";
import { cliFolderOf, lastLines, runInstalledCli } from "./new-cli";
import { VERIFICATION_CHECKS } from "./plan";
import { localPluginsInOrder } from "./plugins";
import { packageManagerExecutable } from "./tools";

/**
 * - `passed`, `failed`: it ran.
 * - `skipped`: this project has nothing to check here.
 * - `blocked`: it should have run and couldn't.
 */
export type CheckStatus = "blocked" | "failed" | "passed" | "skipped";

export interface CheckResult {
  /** What was run, for a person to repeat. Fixed text, never from a plan. */
  command: null | string;
  details: string[];
  id: "database" | VerificationCheck;
  /** The folder it ran in, or `null` for the project as a whole. */
  path: null | string;
  /** Why it failed, was skipped or couldn't run. */
  reason: null | string;
  status: CheckStatus;
}

export interface MigrationReview {
  /** Migrations that weren't there when the plan was made. */
  added: string[];
  path: null | string;
  /**
   * - `notApplicable`: this project owns no database.
   * - `notGenerated`: no migration was added since the plan. Either the schema
   *   didn't change, or nobody ran `vitnode db generate` yet.
   * - `needsReview`: a person has to read the added SQL.
   */
  status: "needsReview" | "notApplicable" | "notGenerated";
}

export const migrationReviewOf = (
  inspection: ProjectInspection,
  plan: UpgradePlan,
): MigrationReview => {
  const path = migrationsPathOf(inspection);
  if (path === null) return { added: [], path, status: "notApplicable" };
  const added = listMigrations(inspection.root, path).filter(
    name => !plan.migrations.existing.includes(name),
  );

  return {
    added,
    path,
    status: added.length > 0 ? "needsReview" : "notGenerated",
  };
};

type Outcome = Omit<CheckResult, "id">;

const outcome = (
  status: CheckStatus,
  rest: Partial<Omit<Outcome, "status">> = {},
): Outcome => ({
  command: null,
  details: [],
  path: null,
  reason: null,
  ...rest,
  status,
});

/** Registration states that lost ground since the plan was made. */
const lostRegistrations = (
  { context }: ProjectInspection,
  plan: UpgradePlan,
): string[] =>
  plan.registrations.flatMap(before => {
    const after = context.plugins.find(({ id }) => id === before.id);

    return (["api", "web"] as const).flatMap(side =>
      before[side] === "registered" && after?.registered[side] !== "registered"
        ? [`${before.id} is no longer registered in the ${side} config.`]
        : [],
    );
  });

/**
 * Checks an upgraded project, one check after another, and reports every one
 * of them - also the ones that could not run. `report` gets each result as
 * soon as it's there.
 */
export const runVerification = async ({
  adapters,
  context: { cwd, env, platform, ui, version },
  database,
  plan,
  report,
}: {
  adapters: UpgradeAdapters;
  context: CommandContext;
  database: boolean;
  plan: UpgradePlan;
  report: (result: CheckResult) => void;
}): Promise<CheckResult[]> => {
  const inspection = inspectProject(cwd, version);
  const { context, root } = inspection;
  const results: CheckResult[] = [];
  const done = (id: CheckResult["id"], found: Outcome) => {
    const result = { ...found, id };
    results.push(result);
    report(result);
  };
  const { run } = adapters;
  const cli = cliFolderOf(inspection);
  const manager = context.packageManager;
  const plugins = localPluginsInOrder(inspection);
  const folders = [
    ...plugins.map(({ path }) => path),
    // A web app uses the API's types, so the API goes first.
    ...context.apps.filter(({ hasWeb }) => !hasWeb).map(({ path }) => path),
    ...context.apps.filter(({ hasWeb }) => hasWeb).map(({ path }) => path),
  ];

  const guarded = async (
    id: CheckResult["id"],
    label: string,
    check: () => Promise<Outcome[]>,
  ) => {
    const task = ui.task(label);
    let found: Outcome[];
    try {
      found = await check();
    } catch (error) {
      found = [outcome("blocked", { reason: errorMessage(error) })];
    }
    task.skip();
    for (const entry of found) done(id, entry);
  };
  const script = async (path: string, name: "build" | "test") => {
    if (manager === null) {
      return outcome("blocked", {
        path,
        reason: "VitNode can't tell which package manager runs its scripts.",
      });
    }
    const executable = packageManagerExecutable(manager, env, platform);
    const result = await run({
      args: [...executable.args, "run", name],
      capture: true,
      command: executable.command,
      cwd: join(root, path),
    });

    return outcome(result.code === 0 ? "passed" : "failed", {
      command: `${manager} run ${name}`,
      details: result.code === 0 ? [] : lastLines(result.output, 20),
      path,
      reason:
        result.code === 0 ? null : `It exited with ${String(result.code)}.`,
    });
  };
  const jsonCommand = async (args: string[]) => {
    const command = `vitnode ${args.join(" ")}`;
    const result = await runInstalledCli(run, cli, [...args, "--json"]);
    const { envelope } = result;
    const passed = result.code === 0 && envelope?.ok === true;

    return [
      outcome(envelope === null ? "blocked" : passed ? "passed" : "failed", {
        command,
        details: passed
          ? []
          : (envelope?.errors.map(({ message, path }) =>
              path === undefined ? message : `${path}: ${message}`,
            ) ?? lastLines(result.output)),
        reason: passed
          ? null
          : envelope === null
            ? "The command printed no result."
            : "It found problems.",
      }),
    ];
  };

  const checks: Record<VerificationCheck, () => Promise<void> | void> = {
    versions: () => {
      const mismatches = versionMismatches(cwd, version, plan);
      done(
        "versions",
        mismatches.length === 0
          ? outcome("passed")
          : outcome("failed", {
              details: mismatches,
              reason: "The installed versions differ from the plan.",
            }),
      );
    },
    lockfile: () => {
      const found = projectFolders(inspection)
        .flatMap(folder =>
          LOCKFILES.map(([file]) =>
            folder === "." ? file : `${folder}/${file}`,
          ),
        )
        .filter(path => existsSync(join(root, path)));
      done(
        "lockfile",
        found.length === 1
          ? outcome("passed", { path: found[0] })
          : outcome("failed", {
              details: found,
              reason:
                found.length === 0
                  ? "The project has no lockfile."
                  : "The project has more than one lockfile.",
            }),
      );
    },
    registrations: () => {
      const lost = lostRegistrations(inspection, plan);
      done(
        "registrations",
        lost.length === 0
          ? outcome("passed")
          : outcome("failed", {
              details: lost,
              reason: "A plugin's registration got lost.",
            }),
      );
    },
    codemods: () => {
      const applied = plan.guides.changes.filter(
        ({ codemod, files }) => codemod !== null && files.length > 0,
      );
      for (const { codemod: id, title } of applied) {
        const codemod = findCodemod(String(id), version, adapters.codemods);
        const pending =
          codemod === null ? [] : pendingFiles(codemod, inspection);
        done(
          "codemods",
          codemod === null
            ? outcome("blocked", {
                reason: `"${title}": this CLI doesn't have that code change.`,
              })
            : pending.length === 0
              ? outcome("passed")
              : outcome("failed", {
                  details: pending,
                  reason: `"${title}" isn't done in every file.`,
                }),
        );
      }
    },
    skills: async () => {
      if (plan.skills.strategy === "none") {
        done(
          "skills",
          outcome("skipped", { reason: "The project has no VitNode skills." }),
        );

        return;
      }
      await guarded("skills", "Checking the project skills", async () =>
        jsonCommand(["skills", "check"]),
      );
    },
    pluginBuilds: async () => {
      if (plugins.length === 0) {
        done(
          "pluginBuilds",
          outcome("skipped", { reason: "The project has no own plugins." }),
        );
      }
      for (const { id, path } of plugins) {
        await guarded("pluginBuilds", `Building ${id}`, async () => {
          const result = await runInstalledCli(run, join(root, path), [
            "build",
            "--plain",
          ]);

          return [
            outcome(result.code === 0 ? "passed" : "failed", {
              command: "vitnode build",
              details: result.code === 0 ? [] : lastLines(result.output, 20),
              path,
              reason: result.code === 0 ? null : "The plugin doesn't build.",
            }),
          ];
        });
      }
    },
    pluginValidate: async () => {
      if (context.plugins.length === 0) {
        done(
          "pluginValidate",
          outcome("skipped", { reason: "The project uses no plugins." }),
        );

        return;
      }
      await guarded("pluginValidate", "Validating the plugins", async () =>
        jsonCommand(["plugin", "validate"]),
      );
    },
    doctor: async () =>
      guarded("doctor", "Running the doctor", async () =>
        jsonCommand(["doctor", "--strict"]),
      ),
    appBuilds: async () => {
      for (const path of context.apps.length === 0 ? [] : folders) {
        const app = context.apps.find(entry => entry.path === path);
        if (app === undefined) continue;
        if (!app.scripts.includes("build")) {
          done(
            "appBuilds",
            outcome("skipped", {
              path,
              reason:
                "It has no build script. An API on Bun runs from its sources.",
            }),
          );
          continue;
        }
        await guarded("appBuilds", `Building ${path}`, async () => [
          await script(path, "build"),
        ]);
      }
    },
    types: async () => {
      for (const path of folders) {
        const dir = join(root, path);
        if (!existsSync(join(dir, "tsconfig.json"))) {
          done(
            "types",
            outcome("skipped", { path, reason: "It has no tsconfig.json." }),
          );
          continue;
        }
        if (findPackageDir(dir, "typescript") === null) {
          done(
            "types",
            outcome("blocked", { path, reason: "TypeScript isn't installed." }),
          );
          continue;
        }
        await guarded("types", `Checking the types of ${path}`, async () => {
          const result = await run({
            args: [resolveBin(dir, "typescript", "tsc"), "--noEmit"],
            capture: true,
            command: process.execPath,
            cwd: dir,
          });

          return [
            outcome(result.code === 0 ? "passed" : "failed", {
              command: "tsc --noEmit",
              details:
                result.code === 0
                  ? []
                  : lastLines(result.output, 200).slice(0, 20),
              path,
              reason: result.code === 0 ? null : "TypeScript found errors.",
            }),
          ];
        });
      }
    },
    tests: async () => {
      const tested = [...new Set([...folders, "."])].filter(
        path => readPackageJson(join(root, path))?.scripts?.test !== undefined,
      );
      // A root script usually runs the ones below it.
      const chosen = tested.includes(".") ? ["."] : tested;
      if (chosen.length === 0) {
        done(
          "tests",
          outcome("skipped", { reason: "No package here has a test script." }),
        );
      }
      for (const path of chosen) {
        await guarded(
          "tests",
          path === "." ? "Running the tests" : `Running the tests of ${path}`,
          async () => [await script(path, "test")],
        );
      }
    },
  };

  // The order is this CLI's own. A plan can't add a check or leave one out.
  for (const id of VERIFICATION_CHECKS) {
    // With other versions installed, the rest would check another project.
    if (id !== "versions" && results[0]?.status === "failed") {
      done(
        id,
        outcome("blocked", {
          reason: "The planned versions aren't installed.",
        }),
      );
    } else await checks[id]();
  }

  if (database && results[0]?.status !== "failed") {
    const folder = context.paths.database;
    if (folder === null) {
      done(
        "database",
        outcome("blocked", { reason: "No single app here owns a database." }),
      );
    } else {
      await guarded("database", "Reading the migration status", async () => {
        const result = await runInstalledCli(run, join(root, folder), [
          "db",
          "status",
          "--json",
        ]);
        const failed = result.envelope?.errors ?? [];
        const unreachable = failed.some(({ code }) =>
          code.startsWith("db.unreachable"),
        );
        // Pending migrations are an answer, not an error, to `db status`.
        const { migrations } = (result.envelope?.data ?? {}) as {
          migrations?: { pending?: string[] };
        };
        const pending = migrations?.pending ?? [];

        return [
          outcome(
            result.envelope === null || unreachable
              ? "blocked"
              : result.code === 0 && pending.length === 0
                ? "passed"
                : "failed",
            {
              command: "vitnode db status",
              details: [...failed.map(({ message }) => message), ...pending],
              path: folder,
              reason:
                pending.length > 0
                  ? "These migrations aren't applied to it yet."
                  : result.code === 0
                    ? null
                    : "The database isn't up to date, or it can't be read.",
            },
          ),
        ];
      });
    }
  }

  return results;
};
