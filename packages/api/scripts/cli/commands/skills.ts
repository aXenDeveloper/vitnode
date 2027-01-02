import type { CommandContext, OutputOptions } from "../context";
import type { FileChange } from "../generate/plan";
import type { SkillsLock, SkillTarget } from "../skills/catalog";
import type { SkillFile, SkillFileState, SkillSelection } from "../skills/sync";
import type { Ui } from "../ui/ui";

import { ConfigError, EXIT_CODE, UserError, ValidationError } from "../errors";
import { applyPlan } from "../generate/plan";
import { inspectProject } from "../project/context";
import {
  applicableSkills,
  loadSkillCatalog,
  missingRequirements,
  SKILL_FOLDERS,
  SKILL_TARGETS,
  skillProjectOf,
  SKILLS_LOCK_PATH,
} from "../skills/catalog";
import { readSkillsLock } from "../skills/lock-file";
import {
  foldersOf,
  inspectSkills,
  isBlocked,
  isDrift,
  planSkills,
} from "../skills/sync";
import { printChanges, printDiff } from "../ui/diff";
import { plural } from "../ui/format";
import { requireConfirmation } from "../ui/prompts";

export interface SkillsSelectOptions extends OutputOptions {
  names?: string[];
  target?: string;
}

export interface SkillsWriteOptions extends SkillsSelectOptions {
  dryRun?: boolean;
  keepLocal?: string[];
  yes?: boolean;
}

const STATE_LABELS: Record<SkillFileState, string> = {
  conflicted: "changed here and in VitNode",
  missing: "missing",
  modified: "changed here",
  outdated: "outdated",
  retired: "no longer shipped",
  unchanged: "up to date",
  unmanaged: "not written by VitNode",
};

const REQUIREMENTS: Record<string, string> = {
  database: "a database",
  web: "a web app",
  workspace: "a workspace for plugins",
};

const load = ({ cwd, result, ui, version }: CommandContext) => {
  const inspection = inspectProject(cwd, version);
  for (const warning of inspection.warnings) {
    if (!warning.code.startsWith("project.")) continue;
    result.warn(warning);
  }
  const catalog = loadSkillCatalog();
  const project = skillProjectOf(inspection, version);
  const { root } = inspection;
  const lock = readSkillsLock(root);
  const applicable = applicableSkills(catalog, project).map(({ name }) => name);

  return { applicable, catalog, lock, project, result, root, ui };
};

type Loaded = ReturnType<typeof load>;

const parseTargets = (target: string | undefined): null | SkillTarget[] => {
  if (target === undefined) return null;
  const targets = SKILL_TARGETS.filter(name =>
    target === "both" ? true : name === target,
  );
  if (targets.length === 0) {
    throw new UserError(`Unknown target "${target}".`, {
      hint: "Use agents, claude or both.",
    });
  }

  return targets;
};

const assertNames = (
  { applicable, catalog, project }: Loaded,
  names: readonly string[],
): void => {
  for (const name of names) {
    if (applicable.includes(name)) continue;
    const skill = catalog.skills.find(candidate => candidate.name === name);
    if (skill === undefined) {
      throw new UserError(`There is no skill named "${name}".`, {
        hint: "Run vitnode skills list to see them.",
      });
    }
    const missing = missingRequirements(skill, project);
    throw new UserError(`${name} doesn't fit this project.`, {
      details: missing.map(fact => `It needs ${REQUIREMENTS[fact] ?? fact}.`),
    });
  }
};

/** An older CLI would undo what a newer one wrote. */
const assertCurrentCatalog = ({ catalog, lock }: Loaded): void => {
  if (lock === null || lock.catalogVersion <= catalog.version) return;
  throw new ConfigError(
    `The skills in this project come from a newer VitNode (${lock.source}).`,
    {
      code: "skills.catalog_newer",
      hint: "Run the command with that version of the CLI, or a later one.",
    },
  );
};

const requireLock = ({ lock }: Loaded): SkillsLock => {
  if (lock !== null) return lock;
  throw new ConfigError("This project has no VitNode skills.", {
    code: "skills.not_installed",
    hint: "Install them with vitnode skills install.",
  });
};

/** Limits a command to the skills and agents it was given. */
const selector = (names: readonly string[], target: null | SkillTarget[]) => {
  const folders = target?.map(name => `${SKILL_FOLDERS[name]}/`);

  return ({ path, skill }: SkillFile) =>
    skill === null ||
    ((names.length === 0 || names.includes(skill)) &&
      (folders === undefined ||
        folders.some(folder => path.startsWith(folder))));
};

const stateOfFiles = (files: readonly SkillFile[]) =>
  files.map(({ path, skill, state }) => ({ path, skill, state }));

const describeBlocked = ({ current, path, skill, state }: SkillFile) => {
  if (current === null) {
    return {
      code: "skills.index_ambiguous",
      message:
        "The markers around VitNode's list of skills don't form one section.",
      nextStep:
        "Keep one vitnode:skills:start marker followed by one vitnode:skills:end marker, or delete all of them.",
      path,
    };
  }
  const keep = skill ?? path;

  return state === "conflicted"
    ? {
        code: "skills.conflict",
        message: "It was edited here, and VitNode has a newer version.",
        nextStep: `Merge the changes into the file, then add --keep-local ${keep}. To take VitNode's version instead, delete the file${skill === null ? "'s section" : ""}.`,
        path,
      }
    : {
        code: "skills.unmanaged",
        message: "A file VitNode didn't write is in the way.",
        nextStep: `Rename it, or keep it as this project's own version with --keep-local ${keep}.`,
        path,
      };
};

const printStates = (ui: Ui, files: readonly SkillFile[]): void => {
  for (const { path, state } of files) {
    const text = `${path} ${ui.colors.muted(`(${STATE_LABELS[state]})`)}`;
    if (state === "unchanged") continue;
    if (state === "modified" || state === "retired") ui.info(text);
    else ui.warning(text);
  }
};

export const runSkillsListCommand = async (
  context: CommandContext,
  _options: OutputOptions,
): Promise<number> => {
  const { result, ui } = context;
  ui.header("Project skills");
  const loaded = load(context);
  const { applicable, catalog, lock, project } = loaded;

  const skills = catalog.skills.map(skill => ({
    name: skill.name,
    summary: skill.summary,
    applicable: applicable.includes(skill.name),
    installed: lock?.skills.includes(skill.name) ?? false,
    requires: missingRequirements(skill, project),
  }));
  result.set({
    catalogVersion: catalog.version,
    installedCatalogVersion: lock?.catalogVersion ?? null,
    skills,
    targets: lock?.targets ?? [],
  });

  ui.table({
    columns: [{ header: "Skill" }, { header: "Installed" }, { header: "Use" }],
    rows: skills.map(skill => [
      skill.name,
      skill.installed ? "yes" : skill.applicable ? "no" : "-",
      skill.applicable
        ? skill.summary
        : ui.colors.muted(
            `needs ${skill.requires.map(fact => REQUIREMENTS[fact] ?? fact).join(" and ")}`,
          ),
    ]),
  });
  ui.line();
  ui.note(
    lock === null
      ? "Not installed. Preview them with vitnode skills install --target both --dry-run."
      : `Written to ${foldersOf(lock.targets)}.`,
  );
  ui.line();

  return Promise.resolve(EXIT_CODE.ok);
};

export const runSkillsCheckCommand = async (
  context: CommandContext,
  { names = [], target }: SkillsSelectOptions,
): Promise<number> => {
  const { result, ui } = context;
  ui.header("Check project skills");
  const loaded = load(context);
  const { applicable, catalog, lock } = loaded;
  assertNames(loaded, names);
  if (lock === null) {
    result.set({
      installed: false,
      catalogVersion: catalog.version,
      installedCatalogVersion: null,
      targets: [],
      files: [],
      notInstalled: applicable,
    });
    ui.note(
      "This project has no VitNode skills, so there is nothing to check.",
    );
    ui.line();

    return Promise.resolve(EXIT_CODE.ok);
  }
  assertCurrentCatalog(loaded);

  const files = inspectSkills({ ...loaded, selection: lock }).files.filter(
    selector(names, parseTargets(target)),
  );
  const notInstalled = applicable.filter(name => !lock.skills.includes(name));
  result.set({
    installed: true,
    catalogVersion: catalog.version,
    installedCatalogVersion: lock.catalogVersion,
    targets: lock.targets,
    files: stateOfFiles(files),
    notInstalled,
  });

  const drift = files.filter(isDrift);
  printStates(ui, files);
  for (const file of files) {
    if (isBlocked(file)) result.error(describeBlocked(file));
    else if (isDrift(file)) {
      result.error({
        code: `skills.${file.state}`,
        message: `The file is ${STATE_LABELS[file.state]}.`,
        nextStep: "Preview the update with vitnode skills update --dry-run.",
        path: file.path,
      });
    } else if (file.state === "retired") {
      result.warn({
        code: "skills.retired",
        message: "VitNode no longer ships this file for this project.",
        nextStep: "Delete it if you don't need it.",
        path: file.path,
      });
    }
  }
  if (files.some(({ state }) => state !== "unchanged")) ui.line();
  if (notInstalled.length > 0) {
    ui.note(`Available and not installed: ${notInstalled.join(", ")}.`);
  }
  if (drift.length > 0) {
    ui.error(
      `${plural(drift.length, "file")} out of date. Preview the update with vitnode skills update --dry-run.`,
    );
    ui.line();

    return Promise.resolve(EXIT_CODE.failure);
  }
  ui.success(`${plural(files.length, "file")} checked, no update needed`);
  ui.line();

  return Promise.resolve(EXIT_CODE.ok);
};

/** Shared by install and update: preview, confirm, write. */
const write = async (
  { prompter, version }: CommandContext,
  loaded: Loaded,
  selection: SkillSelection,
  { dryRun = false, keepLocal = [], yes = false }: SkillsWriteOptions,
  writes: (file: SkillFile) => boolean,
): Promise<number> => {
  const { catalog, lock, result, root, ui } = loaded;
  const inspection = inspectSkills({ ...loaded, selection });
  const { files } = inspection;

  const keep = keepLocal.flatMap(name => {
    const matching = files.filter(
      ({ path, skill }) => path === name || skill === name,
    );
    if (matching.length === 0) {
      throw new UserError(`--keep-local ${name} names no skill or file here.`);
    }

    return matching.map(({ path }) => path);
  });
  const { blocked, changes } = planSkills({
    catalog,
    inspection,
    keepLocal: keep,
    lock,
    root,
    selection,
    source: version,
    writes,
  });
  const report = (written: boolean) => {
    result.set({
      dryRun,
      written,
      catalogVersion: catalog.version,
      targets: selection.targets,
      files: stateOfFiles(files),
      changes: changes.map(({ kind, path }) => ({ kind, path })),
    });
  };
  report(false);

  if (blocked.length > 0) {
    for (const { current, next, path, state } of blocked) {
      if (state !== "conflicted" || next === null) continue;
      ui.note(`Your ${path} (-) and VitNode's version (+):`);
      ui.line();
      printDiff(ui, {
        after: next,
        before: current,
        kind: "update",
        path,
        reasons: [],
      });
      ui.line();
    }
    printStates(ui, files);
    for (const file of blocked) result.error(describeBlocked(file));
    throw new ValidationError(
      `${plural(blocked.length, "file")} ${blocked.length === 1 ? "needs" : "need"} your decision first. Nothing was written.`,
      {
        code: "skills.blocked",
        details: blocked.map(file => {
          const { message, nextStep, path } = describeBlocked(file);

          return `${path}: ${message} ${nextStep}`;
        }),
      },
    );
  }

  const kept = files.filter(({ state }) => state === "modified");
  if (changes.length === 0) {
    ui.success("Up to date. Nothing to write.");
    if (kept.length > 0) {
      ui.note(`${plural(kept.length, "file")} with your own changes, kept.`);
    }
    ui.line();

    return EXIT_CODE.ok;
  }

  previewChanges(ui, changes);
  if (kept.length > 0) {
    ui.line();
    ui.note("Your own changes, left as they are:");
    for (const { path } of kept) ui.line(`    ${path}`);
  }
  ui.line();
  if (dryRun) {
    ui.note("Dry run: nothing was written.");
    ui.line();

    return EXIT_CODE.ok;
  }

  const confirmed = await requireConfirmation({
    message: `Write ${plural(changes.length, "file")}?`,
    prompter,
    ui,
    yes,
  });
  if (!confirmed) {
    ui.note("Nothing was written.");

    return EXIT_CODE.interrupted;
  }
  applyPlan(root, changes);
  report(true);
  ui.success(`${plural(changes.length, "file")} written`);
  ui.line();

  return EXIT_CODE.ok;
};

/** Every file, then a diff of each changed one: a second agent's copy once. */
const previewChanges = (ui: Ui, changes: readonly FileChange[]): void => {
  const shown: FileChange[] = [];
  for (const change of changes) {
    if (change.kind === "create" || change.path === SKILLS_LOCK_PATH) continue;
    const copy = shown.some(
      ({ after, before }) => after === change.after && before === change.before,
    );
    if (copy) continue;
    printDiff(ui, change);
    ui.line();
    shown.push(change);
  }
  printChanges(ui, changes, true);
};

export const runSkillsInstallCommand = async (
  context: CommandContext,
  options: SkillsWriteOptions,
): Promise<number> => {
  const { prompter, ui } = context;
  ui.header(options.dryRun ? "Install skills (dry run)" : "Install skills");
  const loaded = load(context);
  const { applicable, lock } = loaded;
  const names = options.names ?? [];
  assertNames(loaded, names);
  assertCurrentCatalog(loaded);

  let targets = parseTargets(options.target) ?? lock?.targets;
  if (targets === undefined) {
    if (!ui.interactive) {
      throw new UserError("Which coding agents are the skills for?", {
        code: "skills.target_required",
        hint: "Pass --target agents, --target claude or --target both.",
      });
    }
    targets = await prompter.multiSelect<SkillTarget>(
      "Which coding agents are the skills for?",
      [
        {
          checked: true,
          name: "Codex, Cursor and others (.agents/skills)",
          value: "agents",
        },
        {
          checked: true,
          name: "Claude Code (.claude/skills)",
          value: "claude",
        },
      ],
    );
  }

  return write(
    context,
    loaded,
    {
      skills: applicable.filter(
        name =>
          names.length === 0 ||
          names.includes(name) ||
          lock?.skills.includes(name),
      ),
      targets: SKILL_TARGETS.filter(
        name => targets.includes(name) || lock?.targets.includes(name),
      ),
    },
    options,
    // Refreshing what is already there is `update`'s job.
    ({ skill, state }) =>
      skill === null || state === "missing" || state === "unmanaged",
  );
};

export const runSkillsUpdateCommand = async (
  context: CommandContext,
  options: SkillsWriteOptions,
): Promise<number> => {
  const { ui } = context;
  ui.header(options.dryRun ? "Update skills (dry run)" : "Update skills");
  const loaded = load(context);
  const lock = requireLock(loaded);
  const names = options.names ?? [];
  assertNames(loaded, names);
  assertCurrentCatalog(loaded);
  const foreign = names.find(name => !lock.skills.includes(name));
  if (foreign !== undefined) {
    throw new UserError(`${foreign} isn't installed.`, {
      hint: `Install it with vitnode skills install ${foreign}.`,
    });
  }

  return write(
    context,
    loaded,
    { skills: lock.skills, targets: lock.targets },
    options,
    selector(names, parseTargets(options.target)),
  );
};
