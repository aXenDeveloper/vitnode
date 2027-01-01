import type { FileChange } from "../generate/plan";
import type { Ui } from "./ui";

import { unifiedDiff } from "../generate/diff";

export const printDiffLines = (ui: Ui, lines: readonly string[]): void => {
  for (const line of lines) {
    if (ui.mode === "plain") ui.line(line);
    else if (line.startsWith("+++") || line.startsWith("---"))
      ui.line(ui.colors.bold(line));
    else if (line.startsWith("@@")) ui.line(ui.colors.command(line));
    else if (line.startsWith("+")) ui.line(ui.colors.success(line));
    else if (line.startsWith("-")) ui.line(ui.colors.error(line));
    else ui.line(line);
  }
};

export const printDiff = (
  ui: Ui,
  { after, before, path }: FileChange,
): void => {
  printDiffLines(ui, unifiedDiff(path, before, after));
};

/** One line per file: what happened to it, or would. */
export const printChanges = (
  ui: Ui,
  changes: readonly FileChange[],
  dryRun: boolean,
): void => {
  for (const change of changes) {
    const verb =
      change.kind === "create"
        ? dryRun
          ? "would create"
          : "created"
        : dryRun
          ? "would update"
          : "updated";
    const text = `${verb.padEnd(12)} ${change.path}`;
    const detail = change.reasons.join("; ");

    if (dryRun) ui.info(`${text}  ${ui.colors.muted(detail)}`);
    else ui.success(text, detail);
  }
};
