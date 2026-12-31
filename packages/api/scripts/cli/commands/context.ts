import type { CommandContext, OutputOptions } from "../context";
import type { ProjectContext, Registration } from "../project/context";

import { EXIT_CODE } from "../errors";
import { inspectProject } from "../project/context";
import { plural } from "../ui/format";

const MODE_LABELS: Record<NonNullable<ProjectContext["mode"]>, string> = {
  apiMonorepo: "separate web and API apps",
  onlyApi: "API only",
  singleApp: "one app with the API mounted inside it",
};

const REGISTRATION_LABELS: Record<Registration, string> = {
  notApplicable: "-",
  notRegistered: "no",
  registered: "yes",
  unknown: "unknown",
};

/**
 * `vitnode context`: what this project is made of, read from its files. It
 * runs nothing of the project's and needs no installed dependencies.
 */
export const runContextCommand = async (
  { cwd, result, ui, version }: CommandContext,
  options: OutputOptions & { compact?: boolean },
): Promise<number> => {
  const { context, warnings } = inspectProject(cwd, version);
  for (const warning of warnings) result.warn(warning);
  if (options.compact) {
    const data = {
      mode: context.mode,
      runtime: context.runtime,
      paths: context.paths,
      ambiguous: context.ambiguous,
      plugins: context.plugins.map(({ id, registered }) => ({
        id,
        registered,
      })),
    };
    result.set(data);
    if (!options.json) ui.line(JSON.stringify(data));

    return Promise.resolve(EXIT_CODE.ok);
  }
  ui.header("Project context");
  result.set(context);

  const unknown = (field: string, value: null | string) =>
    value ??
    (context.ambiguous.includes(field)
      ? ui.colors.warning("ambiguous")
      : ui.colors.muted("unknown"));
  const { paths } = context;

  ui.keyValue([
    ["Mode", unknown("mode", context.mode && MODE_LABELS[context.mode])],
    ["Workspace", context.workspace ? "yes" : "no"],
    [
      "Package manager",
      unknown(
        "packageManager",
        context.packageManager &&
          `${context.packageManager}${context.packageManagerVersion === null ? "" : ` ${context.packageManagerVersion}`}`,
      ),
    ],
    ["Runtime", unknown("runtime", context.runtime)],
    ["Deploy target", unknown("deployTarget", context.deployTarget)],
    ["Web app", paths.web ?? unknown("paths.web", paths.web)],
    ["API", unknown("paths.api", paths.api)],
    ["Database owner", unknown("paths.database", paths.database)],
    ["You are in", paths.current],
  ]);

  if (context.packages.length > 0) {
    ui.section("VitNode packages");
    ui.table({
      columns: [
        { header: "Package" },
        { header: "Declared" },
        { header: "Installed" },
      ],
      rows: context.packages.map(({ declared, id, installed }) => [
        id,
        [
          ...new Set(
            declared.map(({ range }) => (range === "" ? "any version" : range)),
          ),
        ].join(", "),
        [
          ...new Set(
            installed.map(({ version: found }) => found ?? "not installed"),
          ),
        ].join(", "),
      ]),
    });
  }

  if (context.plugins.length > 0) {
    ui.section("Plugins");
    ui.table({
      columns: [
        { header: "Plugin" },
        { header: "Source" },
        { header: "Web" },
        { header: "API" },
      ],
      rows: context.plugins.map(({ id, path, registered, source }) => [
        id,
        path ?? source,
        REGISTRATION_LABELS[registered.web],
        REGISTRATION_LABELS[registered.api],
      ]),
    });
  }

  if (warnings.length > 0) {
    ui.line();
    for (const { details = [], message, path } of warnings) {
      ui.warning(path === undefined ? message : `${path}: ${message}`);
      for (const detail of details) ui.line(`    ${detail}`);
    }
  }

  ui.line();
  ui.note(
    `Read from files only: nothing of the project ran. ${plural(context.capabilities.length, "command")} available - vitnode context --json lists them.`,
  );
  ui.line();

  return Promise.resolve(EXIT_CODE.ok);
};
