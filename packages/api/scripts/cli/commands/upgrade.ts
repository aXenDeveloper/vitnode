import { resolve } from "node:path";

import type { UpdateChannel } from "../../../src/lib/updates/manifest";
import type { CommandContext, OutputOptions } from "../context";
import type { ResultIssue } from "../json/result";
import type { Ui } from "../ui/ui";
import type { UpgradePlan } from "../upgrade/plan";
import type { DecisionStatus, UpgradeRequest } from "../upgrade/resolve";
import type { UpgradeAdapters } from "../upgrade/sources";
import type { CheckResult, CheckStatus } from "../upgrade/verify";

import { API_PACKAGE } from "../../../src/framework/plugin-routes/core";
import {
  channelOfVersion,
  isStrictVersion,
  UPDATE_CHANNELS,
} from "../../../src/lib/updates/manifest";
import { ConfigError, EXIT_CODE, UserError, ValidationError } from "../errors";
import { inspectProject } from "../project/context";
import { printChanges, printDiff, printDiffLines } from "../ui/diff";
import { plural } from "../ui/format";
import { requireConfirmation } from "../ui/prompts";
import { assertSamePlan, runApply } from "../upgrade/apply";
import { isSharedBranch, readGitState } from "../upgrade/git";
import {
  createPlan,
  readPlanFile,
  shortPlanId,
  writePlanFile,
} from "../upgrade/plan";
import { assertNoOtherRun, ownedFiles } from "../upgrade/record";
import { createUpgradeAdapters } from "../upgrade/sources";
import { installArguments } from "../upgrade/tools";
import { migrationReviewOf, runVerification } from "../upgrade/verify";

export interface UpgradeSelectOptions extends OutputOptions {
  channel?: string;
  target?: string;
}

export interface UpgradePlanOptions extends UpgradeSelectOptions {
  out?: string;
  securityOnly?: boolean;
}

export interface UpgradeApplyOptions extends OutputOptions {
  dryRun?: boolean;
  plan?: string;
  reviewed?: string;
  yes?: boolean;
}

export interface UpgradeVerifyOptions extends OutputOptions {
  database?: boolean;
  plan?: string;
}

const STATUS_LABELS: Record<DecisionStatus, string> = {
  available: "update",
  blocked: "blocked",
  unknown: "unknown",
  upToDate: "up to date",
};

const requestOf = ({
  channel,
  securityOnly = false,
  target,
}: UpgradePlanOptions): UpgradeRequest => {
  if (
    channel !== undefined &&
    !UPDATE_CHANNELS.some(name => name === channel)
  ) {
    throw new UserError(`Unknown channel "${channel}".`, {
      hint: `Use ${UPDATE_CHANNELS.slice(0, -1).join(", ")} or ${String(UPDATE_CHANNELS.at(-1))}.`,
    });
  }
  if (target !== undefined) {
    if (!isStrictVersion(target)) {
      throw new UserError(`"${target}" isn't an exact version.`, {
        hint: "Write it in full, such as 2.1.0 or 2.1.0-canary.4. Ranges and tags can mean another release tomorrow.",
      });
    }
    if (securityOnly) {
      throw new UserError("--target and --security-only can't go together.", {
        hint: "--security-only looks for the smallest fixed version itself.",
      });
    }
    if (channel !== undefined && channelOfVersion(target) !== channel) {
      throw new UserError(`${target} isn't on the ${channel} channel.`, {
        hint: "Leave out --channel, or name a version of that channel.",
      });
    }
  }

  return {
    channel: (channel as undefined | UpdateChannel) ?? null,
    securityOnly,
    target: target ?? null,
  };
};

const makePlan = async (
  { cwd, env, version }: CommandContext,
  request: UpgradeRequest,
  adapters: undefined | UpgradeAdapters,
) => {
  const inspection = inspectProject(cwd, version);
  const used = adapters ?? createUpgradeAdapters(inspection.root, env);
  const prepared = await createPlan({
    adapters: used,
    inspection,
    request,
    version,
  });

  return { ...prepared, adapters: used };
};

const printIssue = (
  ui: Ui,
  { details = [], message, nextStep, path }: ResultIssue,
  write: (text: string) => void,
) => {
  write(path === undefined ? message : `${path}: ${message}`);
  for (const line of details) ui.line(`      ${ui.colors.muted(line)}`);
  if (nextStep !== undefined) ui.line(`      ${nextStep}`);
};

const versionText = (versions: readonly string[]) =>
  versions.length === 0 ? "-" : versions.join(", ");

const printPackages = (ui: Ui, { packages }: UpgradePlan): void => {
  ui.table({
    columns: [
      { header: "Package" },
      { header: "Installed" },
      { header: "Target" },
      { header: "Status" },
      { header: "Source" },
    ],
    rows: packages.map(({ id, installed, source, status, target }) => [
      id,
      versionText(installed),
      status === "available" || status === "blocked" ? (target ?? "-") : "-",
      status === "available"
        ? ui.colors.success(STATUS_LABELS[status])
        : status === "upToDate"
          ? STATUS_LABELS[status]
          : ui.colors.warning(STATUS_LABELS[status]),
      ui.colors.muted(source === "registry" ? "npm" : source),
    ]),
  });
  ui.line();
};

const printAdvisories = (ui: Ui, { packages }: UpgradePlan): void => {
  const found = new Map(
    packages.flatMap(({ advisories }) =>
      advisories.map(advisory => [advisory.id, advisory] as const),
    ),
  );
  for (const { fixed, id, url, versions } of found.values()) {
    ui.warning(
      `Security: ${id} affects ${versions.join(", ")}. ${fixed === null ? "No fixed version yet." : `Fixed in ${fixed}.`}`,
    );
    ui.line(`      ${ui.colors.muted(url)}`);
  }
  if (found.size > 0) ui.line();
};

const printFindings = (ui: Ui, plan: UpgradePlan): void => {
  for (const issue of plan.blockers) printIssue(ui, issue, ui.error);
  for (const issue of plan.reviews) {
    printIssue(ui, issue, text => {
      ui.info(`To review: ${text}`);
    });
  }
  for (const issue of plan.warnings) printIssue(ui, issue, ui.warning);
  if (plan.blockers.length + plan.reviews.length + plan.warnings.length > 0) {
    ui.line();
  }
};

/** `available` and `upToDate` are answers. The other two are not. */
const exitCodeOf = (status: DecisionStatus): number =>
  status === "blocked" || status === "unknown"
    ? EXIT_CODE.failure
    : EXIT_CODE.ok;

const reportIssues = (
  { result }: CommandContext,
  { blockers, status, warnings }: UpgradePlan,
) => {
  for (const issue of blockers) result.error(issue);
  for (const issue of warnings) result.warn(issue);
  if (status === "unknown") {
    result.error({
      code: "upgrade.unknown",
      message:
        "At least one package couldn't be checked, so the project isn't called up to date.",
      nextStep: "Read the warnings, and check those packages yourself.",
    });
  }
};

export const runUpgradeCheckCommand = async (
  context: CommandContext,
  options: UpgradeSelectOptions,
  injected?: UpgradeAdapters,
): Promise<number> => {
  const { result, ui } = context;
  ui.header("Check for upgrades");
  const { plan } = await makePlan(context, requestOf(options), injected);
  result.set({
    status: plan.status,
    channel: plan.channel,
    core: plan.core,
    sources: plan.sources,
    packages: plan.packages,
    guides: plan.guides,
    reviews: plan.reviews,
  });
  reportIssues(context, plan);

  printPackages(ui, plan);
  printAdvisories(ui, plan);
  printFindings(ui, plan);
  if (plan.status === "available") {
    ui.success(
      `An upgrade to ${plan.core.target ?? "newer releases"} is available`,
    );
    ui.note("Make a plan with vitnode upgrade plan --out upgrade-plan.json.");
  } else if (plan.status === "upToDate") {
    ui.success(`Up to date on the ${plan.channel ?? "current"} channel`);
  } else if (plan.status === "blocked") {
    ui.error("The upgrade is blocked. See above for what to do first.");
  } else {
    ui.warning(
      "Nothing to upgrade, but at least one package couldn't be checked.",
    );
  }
  ui.line();

  return exitCodeOf(plan.status);
};

const DATABASE_LABELS = {
  data: "changes data",
  destructive: "deletes data",
  schema: "changes the schema",
} as const;

/** The way to the target, release by release, and what the CLI rewrites. */
const printGuides = (ui: Ui, { guides }: UpgradePlan): void => {
  if (guides.changes.length > 0) {
    ui.section("Upgrade guides");
    guides.changes.forEach((change, index) => {
      const { database, files, optional, release, steps, title, url, work } =
        change;
      const labels = [
        ...(optional ? ["optional"] : []),
        work === "codemod" && steps.length === 0
          ? `the CLI changes ${plural(files.length, "file")}`
          : work === "nothing"
            ? "nothing to do here"
            : files.length > 0
              ? `the CLI changes ${plural(files.length, "file")}, and you do the rest`
              : steps.length === 0 && database !== "none"
                ? "you review the migration"
                : "you do this",
        ...(database === "none" ? [] : [DATABASE_LABELS[database]]),
      ];
      ui.line(
        `  ${String(index + 1)}. ${ui.colors.bold(release)}  ${title}  ${ui.colors.muted(`(${labels.join(", ")})`)}`,
      );
      ui.line(`     ${ui.colors.muted(url)}`);
    });
    ui.line();
  }
  if (guides.edits.length > 0) {
    ui.section("Code changes");
    for (const { diff } of guides.edits) printDiffLines(ui, diff);
    ui.line();
  }
};

const printPlan = (ui: Ui, plan: UpgradePlan): void => {
  printPackages(ui, plan);
  printAdvisories(ui, plan);
  let explained = false;
  for (const { compatibility, id, kind, reason, status } of plan.packages) {
    if (status === "upToDate" || plan.core.target === null) continue;
    if (plan.status === "blocked" && status !== "blocked") continue;
    explained = true;
    ui.info(
      `${id}${kind === "core" || compatibility === null ? "" : ` (${compatibility})`}: ${reason}`,
    );
  }
  if (explained) ui.line();
  printGuides(ui, plan);
  if (plan.operations.length > 0) {
    ui.section("Version changes");
    let last = "";
    for (const { from, id, path, reason, to } of plan.operations) {
      if (path !== last) ui.line(`  ${ui.colors.bold(path)}`);
      last = path;
      ui.line(
        `    ${id}  ${ui.colors.error(from === "" ? '""' : from)} ${ui.symbols.arrow} ${ui.colors.success(to)}  ${ui.colors.muted(reason)}`,
      );
    }
    ui.line(
      `  ${ui.colors.muted(`${plan.lockfile.path ?? "The lockfile"} changes during the install. Its new content isn't known before.`)}`,
    );
    ui.line();
  }
  printFindings(ui, plan);
  if (plan.steps.length > 0) {
    ui.section("Steps");
    plan.steps.forEach(({ by, title }, index) => {
      ui.line(
        `  ${String(index + 1)}. ${title} ${ui.colors.muted(by === "person" ? "(you)" : `(upgrade ${by})`)}`,
      );
    });
    ui.line();
  }
};

export const runUpgradePlanCommand = async (
  context: CommandContext,
  options: UpgradePlanOptions,
  injected?: UpgradeAdapters,
): Promise<number> => {
  const { cwd, result, ui } = context;
  ui.header("Plan an upgrade");
  const { plan } = await makePlan(context, requestOf(options), injected);
  result.set(plan);
  reportIssues(context, plan);
  printPlan(ui, plan);

  if (plan.status === "upToDate") {
    ui.success(
      options.securityOnly === true
        ? "No known security update affects the installed versions"
        : `Up to date on the ${plan.channel ?? "current"} channel`,
    );
  } else if (plan.status === "unknown") {
    ui.warning(
      "Nothing to change, but at least one package couldn't be checked.",
    );
  } else if (plan.status === "blocked") {
    ui.error("This plan is blocked and can't be applied.");
  } else {
    ui.success(`Plan ${shortPlanId(plan.planId)} is ready to review`);
  }

  if (options.out !== undefined) {
    writePlanFile(resolve(cwd, options.out), plan);
    ui.note(`Written to ${options.out}.`);
  } else {
    ui.note("Nothing was written. Save the plan with --out <file>.");
  }
  ui.line();

  return exitCodeOf(plan.status);
};

const requirePlan = (cwd: string, file: string | undefined): UpgradePlan => {
  if (file === undefined) {
    throw new UserError("Which plan? Pass it with --plan <file>.", {
      code: "upgrade.plan_required",
      hint: "Make one with vitnode upgrade plan --out upgrade-plan.json.",
    });
  }

  return readPlanFile(resolve(cwd, file));
};

/** Every review item is confirmed at once, by the id of the plan that holds it. */
const assertReviewed = (
  plan: UpgradePlan,
  reviewed: string | undefined,
): void => {
  if (plan.reviews.length === 0) return;
  const id = shortPlanId(plan.planId);
  if (reviewed === id || reviewed === plan.planId) return;
  throw new ValidationError(
    reviewed === undefined
      ? "Someone has to review this plan first. Nothing was written."
      : `--reviewed ${reviewed} is the id of another plan. Nothing was written.`,
    {
      code: "upgrade.review_required",
      details: plan.reviews.map(({ message }) => message),
      hint: `When that is done, add --reviewed ${id}.`,
    },
  );
};

export const runUpgradeApplyCommand = async (
  context: CommandContext,
  { dryRun = false, plan: file, reviewed, yes = false }: UpgradeApplyOptions,
  injected?: UpgradeAdapters,
): Promise<number> => {
  const { cwd, prompter, result, ui } = context;
  ui.header(dryRun ? "Apply an upgrade (dry run)" : "Apply an upgrade");
  const saved = requirePlan(cwd, file);
  const { root } = inspectProject(cwd, context.version);
  const outcome = {
    planId: saved.planId,
    dryRun,
    applied: false,
    core: saved.core,
    operations: saved.operations,
    files: ownedFiles(saved),
    manualTasks: [] as ResultIssue[],
    skills: null as null | string,
  };
  result.set(outcome);
  assertNoOtherRun(root);

  if (saved.status !== "available") {
    throw new ValidationError(
      saved.status === "blocked"
        ? "This plan is blocked, so it can't be applied."
        : "This plan has nothing to apply.",
      {
        code:
          saved.status === "blocked"
            ? "upgrade.plan_blocked"
            : "upgrade.plan_empty",
        details: saved.blockers.flatMap(({ message, nextStep }) =>
          nextStep === undefined ? [message] : [message, nextStep],
        ),
        hint:
          saved.status === "blocked"
            ? "Solve what blocks it, then create a new plan. No option skips this."
            : undefined,
      },
    );
  }

  // The file only says what was reviewed. What happens comes from here.
  const { adapters, changes, plan } = await makePlan(
    context,
    saved.request,
    injected,
  );
  assertSamePlan(saved, plan);

  const git = await readGitState(context, adapters.run, root, ownedFiles(plan));
  if (git.pending.length > 0) {
    throw new ConfigError(
      "Files this upgrade changes have changes that aren't committed.",
      {
        code: "upgrade.pending_changes",
        details: git.pending,
        hint: "Commit them on a branch for the upgrade, then create a new plan. Nothing was written.",
      },
    );
  }
  if (!git.repository) {
    result.warn({
      code: "upgrade.no_git",
      message: "The project isn't in Git, so there is no diff to review later.",
      nextStep: "Copy the project before you go on.",
    });
  } else if (isSharedBranch(git.branch)) {
    result.warn({
      code: "upgrade.shared_branch",
      message: `The current branch is ${String(git.branch)}.`,
      nextStep: "Create a branch for the upgrade, so it can be reviewed.",
    });
  }

  if (!dryRun) assertReviewed(plan, reviewed);
  printPackages(ui, plan);
  for (const change of changes) {
    printDiff(ui, change);
    ui.line();
  }
  if (dryRun) printChanges(ui, changes, true);
  const manager = String(plan.project.packageManager);
  ui.info(
    `${dryRun ? "would run" : "will run"}    ${manager} ${installArguments(plan.project.packageManager ?? "npm").join(" ")}  ${ui.colors.muted("updates the lockfile and runs the install scripts your package manager allows")}`,
  );
  ui.line();
  for (const { code, message, nextStep } of result.snapshot().warnings) {
    if (code !== "upgrade.no_git" && code !== "upgrade.shared_branch") continue;
    ui.warning(message);
    ui.line(`      ${String(nextStep)}`);
    ui.line();
  }
  if (dryRun) {
    if (plan.reviews.length > 0) {
      ui.note(
        `To apply it, review the plan, then add --reviewed ${shortPlanId(plan.planId)}.`,
      );
    }
    ui.note("Dry run: nothing was written, installed or built.");
    ui.line();

    return EXIT_CODE.ok;
  }

  const confirmed = await requireConfirmation({
    message: `Upgrade to ${plan.core.target ?? "the planned versions"}?`,
    prompter,
    ui,
    yes,
  });
  if (!confirmed) {
    ui.note("Nothing was written.");

    return EXIT_CODE.interrupted;
  }

  const applied = await runApply(context, adapters, root, plan, changes);
  result.set({
    ...outcome,
    applied: true,
    manualTasks: applied.manualTasks,
    skills: applied.skills,
  });
  ui.line();
  ui.section("Next");
  applied.manualTasks.forEach(({ message, nextStep }, index) => {
    ui.line(`  ${String(index + 1)}. ${message}`);
    if (nextStep !== undefined) ui.line(`     ${nextStep}`);
  });
  ui.line();
  ui.note("Nothing was committed, pushed, deployed or changed in a database.");
  ui.line();

  return applied.exitCode;
};

const CHECK_LABELS: Record<CheckResult["id"], string> = {
  appBuilds: "App build",
  codemods: "Code changes",
  database: "Database",
  doctor: "Doctor",
  lockfile: "One lockfile",
  pluginBuilds: "Plugin build",
  pluginValidate: "Plugin validation",
  registrations: "Plugin registrations",
  skills: "Project skills",
  tests: "Tests",
  types: "Types",
  versions: "Installed versions",
};

const printCheck = (
  ui: Ui,
  { command, details, id, path, reason, status }: CheckResult,
): void => {
  const label = `${CHECK_LABELS[id]}${path === null ? "" : ` ${ui.colors.muted(path)}`}`;
  if (status === "passed") {
    ui.success(label, command ?? undefined);

    return;
  }
  if (status === "skipped") {
    ui.info(`${label}  ${ui.colors.muted(`skipped: ${reason ?? ""}`)}`);

    return;
  }
  ui.error(
    `${label}: ${status === "blocked" ? "couldn't run. " : ""}${reason ?? ""}`,
  );
  for (const line of details) ui.line(`      ${ui.colors.muted(line)}`);
};

export const runUpgradeVerifyCommand = async (
  context: CommandContext,
  { database = false, plan: file }: UpgradeVerifyOptions,
  injected?: UpgradeAdapters,
): Promise<number> => {
  const { cwd, env, result, ui, version } = context;
  ui.header("Verify an upgrade");
  const plan = requirePlan(cwd, file);
  const target = plan.packages.find(({ id }) => id === API_PACKAGE)?.target;
  if (target != null && target !== version) {
    throw new ConfigError(
      `This is VitNode CLI ${version}, and the plan upgrades to ${target}.`,
      {
        code: "upgrade.cli_mismatch",
        hint: "Run it with the CLI installed in the project. If that one still has the old version, the plan isn't applied yet.",
      },
    );
  }
  const inspection = inspectProject(cwd, version);
  const checks = await runVerification({
    adapters: injected ?? createUpgradeAdapters(inspection.root, env),
    context,
    database,
    plan,
    report: check => {
      printCheck(ui, check);
    },
  });
  const migrations = migrationReviewOf(inspection, plan);
  // Only a person knows whether these are done, so they never pass or fail.
  const manualSteps = plan.guides.changes.flatMap(
    ({ id, release, steps, title, url }) =>
      steps.map(({ text }) => ({ id, release, text, title, url })),
  );
  const count = (status: CheckStatus) =>
    checks.filter(check => check.status === status).length;
  const verified = count("failed") === 0 && count("blocked") === 0;
  result.set({
    planId: plan.planId,
    core: target ?? plan.core.target,
    verified,
    checks,
    manualSteps,
    migrations,
  });
  for (const { details, id, path, reason, status } of checks) {
    if (status !== "failed" && status !== "blocked") continue;
    result.error({
      code: `upgrade.${id}_${status}`,
      details,
      message: `${CHECK_LABELS[id]}: ${reason ?? status}`,
      path: path ?? undefined,
    });
  }

  ui.line();
  if (manualSteps.length > 0) {
    ui.warning(
      `No check can tell whether ${manualSteps.length === 1 ? "this step is" : "these steps are"} done:`,
    );
    for (const { release, text } of manualSteps) {
      ui.line(`      ${text} ${ui.colors.muted(`(${release})`)}`);
    }
  }
  if (migrations.status === "needsReview") {
    ui.warning(
      `${plural(migrations.added.length, "new migration")} in ${String(migrations.path)}. A person has to review the SQL.`,
    );
  } else if (migrations.status === "notGenerated") {
    ui.info(
      "No new migration. If you haven't yet, run vitnode db generate to see whether the schema changed.",
    );
  }
  const summary = `${plural(count("passed"), "check")} passed, ${String(count("failed"))} failed, ${String(count("blocked"))} couldn't run, ${String(count("skipped"))} skipped`;
  if (verified) ui.success(`Verified: ${summary}`);
  else ui.error(`Not verified: ${summary}`);
  if (!database && migrations.status !== "notApplicable") {
    ui.note("The database wasn't checked. Add --database to read its status.");
  }
  ui.line();

  return verified ? EXIT_CODE.ok : EXIT_CODE.failure;
};
