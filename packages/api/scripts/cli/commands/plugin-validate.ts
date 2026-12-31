import { basename, relative } from "node:path";

import type { CommandContext, OutputOptions } from "../context";
import type { PluginReport } from "../plugins/check-report";
import type {
  DiscoveredPlugin,
  LoadConfiguredPluginIds,
} from "../plugins/discover";
import type { ModuleImporter, PluginCheck } from "../plugins/validate";
import type { Ui } from "../ui/ui";

import { EXIT_CODE, UserError, ValidationError } from "../errors";
import {
  collectChecks,
  countChecks,
  notInstalledCheck,
} from "../plugins/check-report";
import { discoverPlugins, isPluginPackage } from "../plugins/discover";
import { validatePlugin } from "../plugins/validate";
import { findPackageRoot, readPackageJson } from "../project/packages";
import { plural, toDisplayPath } from "../ui/format";

export interface PluginValidateOptions extends OutputOptions {
  name?: string;
}

/** `@acme/blog` → `blog`; `blog` → `blog`. */
const shortNameOf = (packageName: string): string =>
  packageName.includes("/")
    ? packageName.slice(packageName.indexOf("/") + 1)
    : packageName;

/** `blog`, `@vitnode/blog` and `plugins/blog` all name the same plugin. */
export const matchesPlugin = (plugin: DiscoveredPlugin, query: string) =>
  plugin.id === query ||
  shortNameOf(plugin.id) === query ||
  (plugin.root !== null && basename(plugin.root) === query);

/** The line that names the plugin whose results follow. */
export const renderTarget = (
  ui: Ui,
  cwd: string,
  { id, root }: { id: string; root: null | string },
) => {
  const where = root === null ? "" : toDisplayPath(relative(cwd, root)) || ".";
  ui.line(
    ui.mode === "plain"
      ? `${id}${where ? ` (${where})` : ""}`
      : `  ${ui.colors.bold(id)}  ${ui.colors.muted(where)}`,
  );
};

export const renderCheck = (ui: Ui, check: PluginCheck) => {
  const summary = check.summary ?? "";

  switch (check.status) {
    case "error":
      if (ui.mode === "plain") ui.line(`[FAIL] ${check.name}`);
      else ui.line(`  ${ui.colors.error(ui.symbols.error)} ${check.name}`);
      break;
    case "ok":
      ui.success(check.name, summary === "" ? undefined : summary);
      break;
    case "skipped": {
      const reason =
        check.blockedBy === undefined
          ? summary
          : `not run - ${check.blockedBy} failed`;
      if (ui.mode === "plain") {
        ui.line(
          `[${check.blockedBy === undefined ? "SKIP" : "BLOCKED"}] ${check.name}${reason === "" ? "" : ` (${reason})`}`,
        );
      } else {
        ui.line(
          `  ${ui.colors.muted(ui.symbols.pending)} ${check.name}  ${ui.colors.muted(reason === "" ? "skipped" : reason)}`,
        );
      }
      break;
    }
    case "warning":
      ui.warning(summary === "" ? check.name : `${check.name} (${summary})`);
      break;
  }

  check.details.forEach(detail => {
    ui.line(ui.mode === "plain" ? `  ${detail}` : `      ${detail}`);
  });
};

interface ValidateDeps {
  importModule?: ModuleImporter;
  loadIds?: LoadConfiguredPluginIds;
}

/** The plugins to validate: the one `cwd` is in, or the ones that match `name`. */
const validationTargets = async (
  cwd: string,
  name: string | undefined,
  loadIds?: LoadConfiguredPluginIds,
): Promise<Omit<PluginReport, "checks">[]> => {
  const packageRoot = findPackageRoot(cwd);
  if (
    name === undefined &&
    packageRoot !== null &&
    isPluginPackage(packageRoot)
  ) {
    return [
      {
        configured: false,
        id: readPackageJson(packageRoot)?.name ?? packageRoot,
        root: packageRoot,
      },
    ];
  }

  const { plugins } = await discoverPlugins(cwd, { loadIds });
  const selected =
    name === undefined
      ? plugins
      : plugins.filter(plugin => matchesPlugin(plugin, name));

  if (name !== undefined && selected.length === 0) {
    throw new UserError(`No plugin named "${name}" was found.`, {
      code: "plugin.not_found",
      hint:
        plugins.length === 0
          ? "Create one with npx create-vitnode-app --plugin <name>."
          : `Known plugins: ${plugins.map(plugin => plugin.id).join(", ")}`,
    });
  }

  return selected.map(({ configured, id, root }) => ({ configured, id, root }));
};

export const runPluginValidateCommand = async (
  { cwd, result, ui }: CommandContext,
  { name }: PluginValidateOptions,
  deps: ValidateDeps = {},
): Promise<number> => {
  ui.header("Validate plugins");

  const targets = await validationTargets(cwd, name, deps.loadIds);
  const reports: PluginReport[] = [];
  for (const target of targets) {
    if (target.root === null) {
      reports.push({ ...target, checks: [notInstalledCheck(target.id)] });
      continue;
    }
    // Validate one plugin at a time to keep captured output separate.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const validation = await validatePlugin(target.root, {
      importModule: deps.importModule,
    });
    reports.push({ ...target, checks: validation.checks });
  }

  result.set({
    summary: countChecks(reports),
    // Whether an app configures it is only known when all plugins were listed.
    plugins: collectChecks(result, "plugin", cwd, reports).map(
      ({ checks, id, path }) => ({ id, path, checks }),
    ),
  });

  if (reports.length === 0) {
    ui.note("No plugins to validate.");
    ui.line();

    return EXIT_CODE.ok;
  }

  for (const [index, report] of reports.entries()) {
    // The header already ends with a blank line.
    if (index > 0) ui.line();
    renderTarget(ui, cwd, report);
    for (const check of report.checks) renderCheck(ui, check);
  }

  ui.line();

  const invalid = reports
    .filter(({ checks }) => checks.some(({ status }) => status === "error"))
    .map(({ id }) => id);
  if (invalid.length > 0) {
    throw new ValidationError(
      `${plural(invalid.length, "plugin")} failed validation: ${invalid.join(", ")}`,
      { code: "plugin.validation_failed" },
    );
  }

  ui.success(`${plural(reports.length, "plugin")} valid`);
  ui.line();

  return EXIT_CODE.ok;
};
