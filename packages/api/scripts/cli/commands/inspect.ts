import type { CommandContext, OutputOptions } from "../context";
import type {
  InspectedPermissionRef,
  PayloadContract,
  PluginApiLoad,
  PluginApiMetadata,
} from "../inspect/api-metadata";
import type { LoadConfiguredPluginIds } from "../plugins/discover";
import type { ModuleImporter } from "../plugins/validate";
import type { Ui } from "../ui/ui";

import { describeNestedRegistration } from "../../../src/lib/nested-registrations";
import { EXIT_CODE, UserError } from "../errors";
import { diagnosticTargets, loadPluginApi } from "../inspect/api-metadata";
import { projectPath } from "../plugins/check-report";
import { plural } from "../ui/format";
import { renderTarget } from "./plugin-validate";

export interface InspectOptions extends OutputOptions {
  name?: string;
}

export interface InspectDeps {
  importModule?: ModuleImporter;
  loadIds?: LoadConfiguredPluginIds;
}

type Section = "events" | "jobs" | "routes";

const TITLES: Record<Section, string> = {
  events: "Inspect event listeners",
  jobs: "Inspect background jobs",
  routes: "Inspect routes",
};

const permissionLabel = (
  pluginId: string,
  type: string,
  ref?: InspectedPermissionRef,
) =>
  ref === undefined
    ? null
    : `${type} ${ref.plugin !== undefined && ref.plugin !== pluginId ? `${ref.plugin}:` : ""}${ref.module}.${ref.permission}${
        ref.staffType !== undefined && ref.staffType !== type
          ? ` (${ref.staffType} ref - wrong staff type)`
          : ""
      }`;

const renderRoutes = (ui: Ui, id: string, metadata: PluginApiMetadata) => {
  if (metadata.routes.length === 0) {
    ui.note("No routes.");

    return;
  }

  ui.table({
    columns: [
      { header: "Method" },
      { header: "Path" },
      { header: "Staff permission" },
    ],
    rows: metadata.routes.map(route => [
      route.method,
      `/${id}${route.path}`,
      [
        permissionLabel(id, "admin", route.admin),
        permissionLabel(id, "moderator", route.moderator),
      ]
        .filter(label => label !== null)
        .join(", ") || ui.colors.muted("-"),
    ]),
  });
};

const PAYLOAD_LABEL: Record<PayloadContract, string> = {
  none: "none (untyped)",
  schema: "payload schema",
};

const renderJobs = (ui: Ui, metadata: PluginApiMetadata) => {
  if (metadata.jobs.length === 0) ui.note("No cron jobs or queue tasks.");
  else {
    ui.table({
      columns: [
        { header: "Kind" },
        { header: "Name" },
        { header: "Owner" },
        { header: "Contract" },
        { header: "Schedule" },
        { header: "Module" },
      ],
      rows: metadata.jobs.map(job => [
        job.kind,
        job.name,
        job.owner,
        job.payload === undefined
          ? ui.colors.muted("-")
          : PAYLOAD_LABEL[job.payload],
        job.schedule ?? ui.colors.muted("-"),
        job.module,
      ]),
    });
  }
};

const renderListeners = (ui: Ui, metadata: PluginApiMetadata) => {
  if (metadata.listeners.length === 0)
    ui.note("No event listeners or WebSockets.");
  else {
    ui.table({
      columns: [
        { header: "Kind" },
        { header: "Event or id" },
        { header: "Event owner" },
        { header: "Contract" },
        { header: "Listener" },
        { header: "Module" },
      ],
      rows: metadata.listeners.map(listener => [
        listener.kind,
        listener.event,
        listener.eventOwner ?? ui.colors.muted("-"),
        listener.payload === undefined
          ? ui.colors.muted("-")
          : PAYLOAD_LABEL[listener.payload],
        listener.name ?? ui.colors.muted("-"),
        listener.module,
      ]),
    });
  }

  ui.line();
  if (metadata.eventDefinitions.length === 0) {
    ui.note("No event definitions in buildApiPlugin({ eventDefinitions }).");
  } else {
    ui.table({
      columns: [
        { header: "Event definition" },
        { header: "Owner" },
        { header: "Contract" },
      ],
      rows: metadata.eventDefinitions.map(event => [
        event.name,
        event.owner,
        PAYLOAD_LABEL[event.payload],
      ]),
    });
  }
};

const IGNORED_KINDS: Record<Section, ReadonlySet<string>> = {
  events: new Set(["events", "webSockets"]),
  jobs: new Set(["cronJobs", "queueTasks"]),
  routes: new Set(),
};

const ignoredIn = (section: Section, metadata: PluginApiMetadata) =>
  metadata.ignored.filter(item => IGNORED_KINDS[section].has(item.kind));

const renderIgnored = (
  ui: Ui,
  id: string,
  metadata: PluginApiMetadata,
  section: Section,
) => {
  const ignored = ignoredIn(section, metadata);
  if (ignored.length === 0) return;

  ui.line();
  ui.warning(`Ignored - ${plural(ignored.length, "registration")} never run`);
  for (const entry of ignored) {
    ui.line(`    ${describeNestedRegistration(entry, id)}`);
  }
};

/** The part of a plugin's metadata each command reports with `--json`. */
const sectionData = (section: Section, metadata: PluginApiMetadata) => {
  if (section === "routes") {
    return {
      routes: metadata.routes.map(
        ({ admin, method, moderator, modulePath, path }) => ({
          method,
          path,
          module: modulePath,
          staffPermissions: {
            admin: admin ?? null,
            moderator: moderator ?? null,
          },
        }),
      ),
    };
  }
  if (section === "jobs") return { jobs: metadata.jobs };

  return {
    listeners: metadata.listeners,
    eventDefinitions: metadata.eventDefinitions,
  };
};

const run = async (
  section: Section,
  { cwd, result, ui }: CommandContext,
  { name }: InspectOptions,
  deps: InspectDeps = {},
): Promise<number> => {
  ui.header(TITLES[section]);

  const targets = await diagnosticTargets(cwd, name, deps.loadIds);
  if (name !== undefined && targets.length === 0) {
    throw new UserError(`No plugin named "${name}" was found.`, {
      code: "plugin.not_found",
      hint: "Pass the plugin's package name, or run the command inside the plugin.",
    });
  }

  const loads: PluginApiLoad[] = [];
  for (const { id, root } of targets) {
    // Loading a plugin may print to the console.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    loads.push(await loadPluginApi(id, root, deps.importModule));
  }

  result.set({
    plugins: loads.map(load => ({
      id: load.id,
      path: projectPath(cwd, load.root),
      status: load.status,
      ...(load.status === "loaded"
        ? sectionData(section, load.metadata)
        : { reason: load.reason }),
    })),
  });
  for (const load of loads) {
    if (load.status === "error") {
      result.error({
        code: "inspect.load_failed",
        message: `${load.id} could not be loaded.`,
        details: load.reason.split("\n"),
        nextStep:
          "Fix the error, build the plugin, then run the command again.",
        plugin: load.id,
      });
    }
    if (load.status !== "loaded") continue;
    for (const entry of ignoredIn(section, load.metadata)) {
      result.warn({
        code: "inspect.nested_registration",
        message: describeNestedRegistration(entry, load.id),
        plugin: load.id,
      });
    }
  }

  if (loads.length === 0) {
    ui.note("No plugins to inspect.");
    ui.line();

    return EXIT_CODE.ok;
  }

  for (const [index, load] of loads.entries()) {
    if (index > 0) ui.line();
    renderTarget(ui, cwd, load);

    if (load.status !== "loaded") {
      if (load.status === "error") ui.error(load.reason);
      else ui.note(`Skipped: ${load.reason}.`);
      continue;
    }

    if (section === "routes") renderRoutes(ui, load.id, load.metadata);
    if (section === "jobs") renderJobs(ui, load.metadata);
    if (section === "events") renderListeners(ui, load.metadata);
    renderIgnored(ui, load.id, load.metadata, section);
  }

  ui.line();
  ui.note(
    section === "routes"
      ? "Read from each plugin's build output; declarations only. Paths are under the app's API base path (/api in the starter apps). Staff permissions are the guards declared on buildRoute - access checks inside handlers or middleware are not listed."
      : "Read from each plugin's build output; declarations only. Each plugin's buildApiPlugin factory was called, but no handler ran and nothing was scheduled or sent.",
  );
  ui.line();

  const failed = loads.filter(({ status }) => status === "error").length;
  if (failed > 0) {
    ui.error(`${plural(failed, "plugin")} could not be loaded.`);
    ui.line();

    return EXIT_CODE.failure;
  }

  return EXIT_CODE.ok;
};

export const runInspectRoutesCommand = async (
  context: CommandContext,
  options: InspectOptions,
  deps?: InspectDeps,
) => run("routes", context, options, deps);

export const runInspectJobsCommand = async (
  context: CommandContext,
  options: InspectOptions,
  deps?: InspectDeps,
) => run("jobs", context, options, deps);

export const runInspectEventsCommand = async (
  context: CommandContext,
  options: InspectOptions,
  deps?: InspectDeps,
) => run("events", context, options, deps);
