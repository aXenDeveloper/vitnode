import type { ProjectInspection } from "../project/context";

import { versionInRange } from "../../../src/lib/updates/manifest";
import { GenerationPlan } from "../generate/plan";
import { projectFolders } from "./fingerprints";
import { replaceScripts } from "./package-json";

/** Runs the installed CLI and returns what it printed. */
export type AskCli = (args: readonly string[]) => Promise<string>;

/**
 * A reviewed rewrite of project files. It ships with the CLI, and a guide can
 * only name it: nothing downloaded is ever run.
 *
 * `rewrite` has to be pure and to change nothing the second time.
 */
export interface Codemod {
  /**
   * Asks the CLI that was just installed whether the new code works there.
   * Returns what is wrong, or `null`.
   */
  confirm: (ask: AskCli) => Promise<null | string>;
  /** The only files it may touch, relative to the project root. */
  files: (inspection: ProjectInspection) => string[];
  id: string;
  /** Places that look similar and that a person has to judge. */
  leftAlone: (path: string, source: string) => string[];
  rewrite: (path: string, source: string) => string;
  /** The targets it was reviewed for. */
  targets: string;
}

const I18N_CHECK = { from: "vitnode i18n:check", to: "vitnode i18n check" };

/**
 * Both names run the same command. `create-vitnode-app` wrote the old one
 * until 2.0.0-canary.14.
 */
const i18nCheckScript: Codemod = {
  confirm: async ask => {
    for (const command of [I18N_CHECK.from, I18N_CHECK.to]) {
      const help = await ask([...command.split(" ").slice(1), "--help"]);
      // An unknown command prints the general help, with another first line.
      if (!help.includes(`Usage: ${command} `)) {
        return `The installed CLI has no "${command}".`;
      }
    }

    return null;
  },
  files: inspection =>
    projectFolders(inspection).map(folder =>
      folder === "." ? "package.json" : `${folder}/package.json`,
    ),
  id: "i18n-check-script",
  leftAlone: (_, source) =>
    Object.entries(
      (JSON.parse(source) as { scripts?: Record<string, unknown> }).scripts ??
        {},
    ).flatMap(([name, command]) =>
      typeof command === "string" &&
      command !== I18N_CHECK.from &&
      command.includes(I18N_CHECK.from)
        ? [`The script "${name}" also does something else.`]
        : [],
    ),
  rewrite: (path, source) =>
    replaceScripts(path, source, I18N_CHECK.from, I18N_CHECK.to),
  targets: ">=2.0.0-canary.13",
};

export const CODEMODS: readonly Codemod[] = [i18nCheckScript];

export const findCodemod = (
  id: string,
  target: string,
  codemods: readonly Codemod[],
): Codemod | null =>
  codemods.find(
    codemod => codemod.id === id && versionInRange(target, codemod.targets),
  ) ?? null;

export interface CodemodPreview {
  /** The files it changes. */
  files: string[];
  leftAlone: { path: string; reason: string }[];
}

/** Runs a codemod on the plan's copy of the project. Writes nothing. */
export const previewCodemod = (
  codemod: Codemod,
  inspection: ProjectInspection,
  overlay: GenerationPlan,
): CodemodPreview => {
  const preview: CodemodPreview = { files: [], leftAlone: [] };
  for (const path of codemod.files(inspection)) {
    const source = overlay.read(path);
    if (source === null) continue;
    const next = codemod.rewrite(path, source);
    if (next !== source) {
      overlay.update(path, next, codemod.id);
      preview.files.push(path);
    }
    preview.leftAlone.push(
      ...codemod.leftAlone(path, next).map(reason => ({ path, reason })),
    );
  }

  return preview;
};

/** The files a codemod would still change: none after it did its work. */
export const pendingFiles = (
  codemod: Codemod,
  inspection: ProjectInspection,
  overlay = new GenerationPlan(inspection.root),
): string[] =>
  codemod.files(inspection).filter(path => {
    const source = overlay.read(path);

    return source !== null && codemod.rewrite(path, source) !== source;
  });
