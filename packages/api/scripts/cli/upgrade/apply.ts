import { join } from "node:path";

import type { CommandContext } from "../context";
import type { FileChange } from "../generate/plan";
import type { ResultIssue } from "../json/result";
import type { UpgradePlan } from "./plan";
import type { ApplyPhase } from "./record";
import type { UpgradeAdapters } from "./sources";

import { ConfigError, EXIT_CODE, RuntimeError } from "../errors";
import { applyPlan } from "../generate/plan";
import { inspectProject } from "../project/context";
import { plural } from "../ui/format";
import { findCodemod } from "./codemods";
import { readInventory } from "./inventory";
import { cliFolderOf, lastLines, runInstalledCli } from "./new-cli";
import { shortPlanId } from "./plan";
import { localPluginsInOrder } from "./plugins";
import { ownedFiles, takeLock, UpgradeRecord } from "./record";
import {
  installArguments,
  packageManagerExecutable,
  restoreCommand,
} from "./tools";

/** Every place where another version than the planned one is installed. */
export const versionMismatches = (
  cwd: string,
  cliVersion: string,
  plan: Pick<UpgradePlan, "packages">,
): string[] => {
  const { packages } = readInventory(inspectProject(cwd, cliVersion));

  return plan.packages.flatMap(({ id, kind, status, target }) => {
    const found = packages.find(entry => entry.id === id);
    if (found === undefined) return [`${id} is no longer declared.`];
    // Nothing was planned for it, so nothing is promised about its copies.
    if (target === null || (status !== "available" && kind !== "core")) {
      return [];
    }

    const wrong = found.installed.filter(({ version }) => version !== target);
    const reported = new Set(wrong.map(({ version }) => version));

    return [
      ...wrong.map(({ path, version }) => ({
        version,
        where: path === "." ? "the project root" : path,
      })),
      // A copy of a version named above is most likely the same folder.
      ...found.copies
        .filter(({ version }) => version !== target && !reported.has(version))
        .map(({ through, version }) => ({ version, where: through })),
    ].map(
      ({ version, where }) =>
        `${id} in ${where}: ${version ?? "not installed"} instead of ${target}`,
    );
  });
};

export interface ApplyOutcome {
  exitCode: number;
  /** What a person has to do now, in order. */
  manualTasks: ResultIssue[];
  skills: "manual" | "none" | "unchanged" | "updated";
}

/**
 * Applies a plan that was checked and confirmed: manifests, install, version
 * check, skills, plugin builds. No step touches a database, a branch or a
 * deployment.
 *
 * Until the install succeeds, a failure puts the manifests and the lockfile
 * back. Later failures leave the upgraded project in place: the earlier
 * `node_modules` is gone, and the error is worth looking at.
 */
export const runApply = async (
  { cwd, env, platform, signals, ui, version }: CommandContext,
  adapters: UpgradeAdapters,
  root: string,
  plan: UpgradePlan,
  changes: readonly FileChange[],
): Promise<ApplyOutcome> => {
  const manager = plan.project.packageManager;
  if (manager === null) throw new Error("A plan to apply names its manager.");
  const executable = packageManagerExecutable(manager, env, platform);
  const release = takeLock(root, plan.planId);
  const record = new UpgradeRecord(root, plan);
  let interrupted = false;
  const onSignal = () => {
    interrupted = true;
  };
  // The child process gets the signal too. This one stays to clean up.
  signals.once("SIGINT", onSignal);
  signals.once("SIGTERM", onSignal);
  let phase: ApplyPhase = "manifests";
  const enter = (next: ApplyPhase) => {
    phase = next;
    record.phase(next, "running");
  };

  const undo = (): string[] => {
    const { kept, restored } = record.restore();

    return [
      ...(restored.length > 0
        ? [`Put back as before: ${restored.join(", ")}.`]
        : []),
      ...(kept.length > 0
        ? [
            `Changed by someone else meanwhile, so left alone: ${kept.join(", ")}. The earlier copies are in ${record.folder}/before.`,
          ]
        : []),
      `node_modules may hold a mix of versions. Run ${restoreCommand(manager)} in the project root.`,
    ];
  };

  try {
    record.start();
    applyPlan(root, changes);
    record.own();
    ui.success(`${plural(changes.length, "file")} changed`);

    enter("install");
    const task = ui.task(`Installing with ${manager}`);
    const install = await adapters
      .run({
        args: [...executable.args, ...installArguments(manager)],
        capture: true,
        command: executable.command,
        cwd: root,
      })
      // It never started. The manifests have to go back all the same.
      .catch((error: unknown) => ({
        code: EXIT_CODE.failure,
        output: error instanceof Error ? error.message : String(error),
      }));
    if (ui.verbose) ui.line(install.output.trimEnd());
    // The install wrote the lockfile, so undoing covers it. It writes no
    // package.json: one that changed meanwhile is somebody's edit.
    const manifests = new Set(changes.map(({ path }) => path));
    record.own(ownedFiles(plan).filter(path => !manifests.has(path)));
    if (install.code !== 0 || interrupted) {
      task.fail(`${manager} install failed`);
      throw new RuntimeError(
        interrupted
          ? "The upgrade was stopped during the install."
          : `${manager} install failed, so the upgrade was undone.`,
        {
          code: interrupted ? "upgrade.stopped" : "upgrade.install_failed",
          details: [...undo(), ...lastLines(install.output)],
          exitCode: interrupted ? EXIT_CODE.interrupted : EXIT_CODE.failure,
          hint: "Fix the problem, then create a new plan.",
        },
      );
    }
    task.succeed(`Installed with ${manager}`);

    enter("versions");
    const mismatches = versionMismatches(cwd, version, plan);
    if (mismatches.length > 0) {
      throw new RuntimeError(
        "The install brought other versions than the plan, so the upgrade was undone.",
        {
          code: "upgrade.versions_differ",
          details: [...mismatches, ...undo()],
          hint: "Look for version rules in .npmrc or the root package.json, then create a new plan.",
        },
      );
    }
    const unconfirmed = await confirmCodemods(
      adapters,
      cliFolderOf(inspectProject(cwd, version)),
      plan,
    );
    if (unconfirmed !== null) {
      throw new RuntimeError(
        "A code change doesn't fit the installed version, so the upgrade was undone.",
        {
          code: "upgrade.codemod_unconfirmed",
          details: [unconfirmed, ...undo()],
          hint: "Make the plan with the CLI of the target version instead.",
        },
      );
    }
    ui.success(
      `Every VitNode package is on ${plan.core.target ?? "its target"}`,
    );

    enter("skills");
    const inspection = inspectProject(cwd, version);
    const skills = await updateSkills(adapters, cliFolderOf(inspection), plan);
    if (skills.outcome === "updated") ui.success("Project skills updated");

    enter("plugins");
    for (const { id, path } of localPluginsInOrder(inspection)) {
      const build = await ui.runTask(`Building ${id}`, async () =>
        runInstalledCli(adapters.run, join(root, path), ["build", "--plain"]),
      );
      if (build.code === 0) continue;
      throw new RuntimeError(`${id} doesn't build with the new version.`, {
        code: "upgrade.plugin_build_failed",
        details: lastLines(build.output, 20),
        hint: `The new packages are installed. Fix the plugin, then run vitnode upgrade verify. To go back instead, restore the package.json files and the lockfile, then run ${restoreCommand(manager)}.`,
      });
    }

    record.phase("done", "finished");

    return {
      exitCode: EXIT_CODE.ok,
      manualTasks: [
        ...plan.guides.changes.flatMap(({ id, release, steps, title, url }) =>
          steps
            .filter(({ when }) => when === "after")
            .map(({ text }) => ({
              code: `upgrade.guide.${id}`,
              message: `${title} (${release}): ${text}`,
              nextStep: url,
            })),
        ),
        ...skills.tasks,
        ...(plan.migrations.review === "required"
          ? [
              {
                code: "upgrade.migration_review",
                message:
                  "The new version may change the database schema. No migration was generated or applied.",
                nextStep:
                  "Run vitnode db generate --name vitnode-upgrade in the app that owns the database, then review the SQL.",
                path: plan.migrations.path ?? undefined,
              },
            ]
          : []),
        {
          code: "upgrade.verify",
          message: "Nothing has checked the upgraded project yet.",
          nextStep:
            "Run vitnode upgrade verify with the same plan and the project's own CLI.",
        },
      ],
      skills: skills.outcome,
    };
  } catch (error) {
    try {
      record.phase(phase, "failed");
    } catch {
      // The error below matters more than its record.
    }
    throw error;
  } finally {
    signals.off("SIGINT", onSignal);
    signals.off("SIGTERM", onSignal);
    release();
  }
};

/** Asks the installed CLI whether what the codemods wrote works there. */
const confirmCodemods = async (
  { codemods, run }: UpgradeAdapters,
  cwd: string,
  { core, guides }: UpgradePlan,
): Promise<null | string> => {
  for (const { codemod: id, files } of guides.changes) {
    if (id === null || files.length === 0) continue;
    const problem = await findCodemod(id, core.target ?? "", codemods)?.confirm(
      async args => (await runInstalledCli(run, cwd, [...args])).output,
    );
    if (problem != null) return problem;
  }

  return null;
};

/**
 * Runs `skills update` of the new CLI, but only when it ships the catalog the
 * plan was reviewed with. Edited files and conflicts are never touched.
 */
const updateSkills = async (
  { run }: UpgradeAdapters,
  cwd: string,
  { skills }: UpgradePlan,
): Promise<{ outcome: ApplyOutcome["skills"]; tasks: ResultIssue[] }> => {
  if (skills.strategy === "none") return { outcome: "none", tasks: [] };
  const manual = (message: string, nextStep: string) => ({
    outcome: "manual" as const,
    tasks: [{ code: "upgrade.skills_review", message, nextStep }],
  });
  const preview = await runInstalledCli(run, cwd, [
    "skills",
    "update",
    "--dry-run",
    "--json",
  ]);
  const data = preview.envelope?.data as null | {
    catalogVersion?: number;
    changes?: unknown[];
  };
  if (data?.catalogVersion === undefined) {
    return manual(
      preview.envelope?.errors[0]?.message ??
        "The new CLI couldn't check the project skills.",
      "Run vitnode skills check and read what it says.",
    );
  }
  if (data.catalogVersion !== skills.reviewedCatalogVersion) {
    return manual(
      "The new version ships other project skills than the ones you reviewed.",
      "Preview them with vitnode skills update --dry-run, then write them with --yes.",
    );
  }
  if (preview.code !== 0) {
    return manual(
      "Some project skills were edited here and changed in VitNode, so none were updated.",
      "Run vitnode skills update --dry-run and merge the files it names.",
    );
  }
  if (data.changes?.length === 0) return { outcome: "unchanged", tasks: [] };
  const update = await runInstalledCli(run, cwd, [
    "skills",
    "update",
    "--yes",
    "--json",
  ]);

  return update.code === 0
    ? { outcome: "updated", tasks: [] }
    : manual(
        "The project skills couldn't be updated.",
        "Run vitnode skills update --dry-run and read what it says.",
      );
};

/** @throws {ConfigError} when a second plan is not the one that was reviewed. */
export const assertSamePlan = (reviewed: UpgradePlan, now: UpgradePlan) => {
  if (reviewed.planId === now.planId) return;
  const files = reviewed.fingerprints.flatMap(({ digest, path }) => {
    const current = now.fingerprints.find(entry => entry.path === path);

    return current === undefined || current.digest !== digest ? [path] : [];
  });
  const added = now.fingerprints.flatMap(({ path }) =>
    reviewed.fingerprints.some(entry => entry.path === path) ? [] : [path],
  );
  const targets = now.packages.flatMap(({ id, target }) => {
    const before = reviewed.packages.find(entry => entry.id === id)?.target;

    return before === target
      ? []
      : [
          `${id}: the plan says ${before ?? "nothing"}, now it would be ${target ?? "nothing"}.`,
        ];
  });
  const guides =
    JSON.stringify(reviewed.guides) === JSON.stringify(now.guides)
      ? []
      : ["The upgrade guides say something else now."];
  const details = [
    ...[...files, ...added].map(path => `${path} changed.`),
    ...targets,
    ...guides,
  ];
  throw new ConfigError("The project no longer matches this plan.", {
    code: "upgrade.plan_stale",
    details:
      details.length > 0
        ? details
        : [
            "The published releases or the CLI changed since the plan was made.",
          ],
    hint: `Nothing was written. Create a new plan and review it: ${shortPlanId(reviewed.planId)} can't be applied anymore.`,
  });
};
