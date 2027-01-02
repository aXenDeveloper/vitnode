import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import type {
  createSetupEngine as CreateSetupEngine,
  InstalledSection,
  SetupEngine,
  SetupSection,
} from "../../../src/setup/engine.server";
import type { SetupReport } from "../../../src/setup/report";
import type { VitNodeApiConfig } from "../../../src/vitnode.config";
import type { DrizzleProjectConfig } from "../../prepare-database";
import type { CommandContext, OutputOptions } from "../context";
import type { DatabaseServices } from "../db/database";
import type { LoadIcon } from "../home/write-home";
import type { PluginName } from "../home/write-names";
import type { Ui } from "../ui/ui";

import { createSilentUi } from "../context";
import { createDatabaseServices, explain } from "../db/database";
import {
  applyPendingMigrations,
  prepareDevelopmentDatabase,
} from "../db/prepare";
import { isOnlyFeatureTables } from "../db/statements";
import { CliError, EXIT_CODE, RuntimeError, UserError } from "../errors";
import { prepareFeaturePackages } from "../feature/packages";
import { findStartingAuthors } from "../feature/starting-authors";
import { FRONTEND_PACKAGE } from "../frontend";
import { findHomeRoot, writeHome } from "../home/write-home";
import { writeNames } from "../home/write-names";
import { resolveFromProject } from "../project/packages";
import { requireDatabaseProject } from "../project/project";
import { withQuietOutput } from "../ui/capture-output";

export interface SetupOptions extends OutputOptions {
  /** Only check the file. */
  check?: boolean;
  example?: boolean;
  file?: string;
  /** The options' help, when `--help` was asked for. */
  help?: boolean;
  helpText?: string;
}

const DEFAULT_FILE = "site.yaml";
const MAX_FILE_BYTES = 1024 * 1024;
const ENGINE = "@vitnode/api/setup/engine.server";

const importFile = async <T>(file: string): Promise<T> =>
  (await import(pathToFileURL(file).href)) as T;

/** Where `specifier` resolves from the app, or `null` when it does not exist. */
const findInApp = (root: string, specifier: string): null | string => {
  try {
    const file = createRequire(join(root, "package.json")).resolve(specifier);

    return existsSync(file) ? file : null;
  } catch {
    return null;
  }
};

interface IconSource {
  canonicalIconName: (name: string) => string;
  load: LoadIcon;
}

/** The icon set of the app's front end; `null` in a project that is only an API. */
const loadIconSource = async (root: string): Promise<IconSource | null> => {
  const file = findInApp(root, `${FRONTEND_PACKAGE}/components/ui/icon-source`);

  return file === null ? null : importFile<IconSource>(file);
};

const readMessages = (root: string, id: string): object => {
  const file = findInApp(root, `${id}/locales/en.json`);

  return file === null
    ? {}
    : (JSON.parse(readFileSync(file, "utf8")) as object);
};

const readLabels = (root: string, pluginIds: readonly string[]) =>
  Object.assign({}, ...pluginIds.map(id => readMessages(root, id))) as Record<
    string,
    string
  >;

const readSections = async (
  root: string,
  pluginIds: readonly string[],
): Promise<InstalledSection[]> => {
  const sections: InstalledSection[] = [];
  for (const pluginId of pluginIds) {
    const file = findInApp(root, `${pluginId}/setup`);
    if (file === null) continue;
    const { default: section } = await importFile<{ default?: SetupSection }>(
      file,
    );
    if (section) sections.push({ pluginId, section });
  }

  return sections;
};

/** The setup engine of the app at `root`, in the app's own module instances. */
const loadEngine = async (root: string): Promise<SetupEngine> => {
  const [{ getConfig }, { createSetupEngine }, icons] = await Promise.all([
    import("../../get-config"),
    importFile<{ createSetupEngine: typeof CreateSetupEngine }>(
      resolveFromProject(root, ENGINE),
    ),
    // An API-only project has no icon set to check names against.
    loadIconSource(root),
  ]);
  const config: VitNodeApiConfig = await getConfig({
    baseDir: root,
    type: "api.config",
  });
  const pluginIds = config.plugins.map(plugin => plugin.pluginId);

  return createSetupEngine({
    config,
    ...(icons ? { iconName: icons.canonicalIconName } : {}),
    labels: readLabels(root, [FRONTEND_PACKAGE, ...pluginIds]),
    sections: await readSections(root, pluginIds),
  });
};

const readSource = (file: string, label: string): string => {
  if (!existsSync(file)) {
    throw new UserError(`There is no ${label} here.`, {
      hint: `Write one: vitnode setup --example > ${label}`,
    });
  }
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES) {
    throw new UserError(`${label} has to be a file of at most 1 MiB.`);
  }

  return readFileSync(file, "utf8");
};

/** The engine lives in the app's copy of the package, so its errors go by name. */
const explainError = (error: unknown, started: boolean): unknown => {
  if (error instanceof CliError || !(error instanceof Error)) return error;
  if (error.name === "SetupFileError") {
    const { issues } = error as Error & { issues: readonly string[] };

    return new CliError(
      "validation",
      `${String(issues.length)} ${issues.length === 1 ? "problem" : "problems"} in the setup file. Nothing was written.`,
      { code: "setup.invalid", details: issues },
    );
  }
  if (error.name === "SetupError" || error.name === "SetupRequestError") {
    return new RuntimeError(error.message, {
      cause: error,
      code: "setup.failed",
      ...(started
        ? {
            hint: "Fix it and run vitnode setup again. It keeps what is there and adds the rest.",
          }
        : {}),
    });
  }

  return error;
};

const plural = (noun: string): string =>
  noun.endsWith("y") ? `${noun.slice(0, -1)}ies` : `${noun}s`;

const counts = (entries: ReadonlyMap<string, number>): string =>
  [...entries]
    .map(
      ([noun, count]) =>
        `${String(count)} ${count === 1 ? noun : plural(noun)}`,
    )
    .join(", ");

const renderReport = (
  ui: Ui,
  report: SetupReport,
  { label, seconds, webUrl }: { label: string; seconds: string; webUrl: URL },
): void => {
  ui.line(
    report.created.size > 0
      ? `Created: ${counts(report.created)} (${seconds}s)`
      : report.skipped.length > 0
        ? `Nothing added (${seconds}s)`
        : `Nothing to add: the site has everything in ${label} (${seconds}s)`,
  );
  if (report.created.size > 0 && report.existing.size > 0) {
    ui.line(`Already there: ${counts(report.existing)}`);
  }
  report.notes.forEach(note => {
    ui.line(note);
  });
  report.skipped.forEach(reason => {
    ui.line(`Skipped, the site has changed since the first run: ${reason}`);
  });
  if (report.accounts.length > 0) {
    ui.line(`Sign in with the passwords in ${label}:`);
    report.accounts.forEach(({ email, name, role }) => {
      ui.line(
        `  ${email}  ${name}${role ? ` (${role}, signed in to /admin just now)` : ""}`,
      );
    });
  }
  ui.line(
    `Open once the site runs: ${[
      ...report.links.map(({ path }) => path),
      "/admin",
    ]
      .map(path => new URL(path, webUrl).href)
      .join("  ")}`,
  );
};

/**
 * What the migrations lack, read without changing anything. Tables of app
 * `features` wait until the members exist, because their starting rows name
 * them. `everything` also when drizzle-kit can't tell, as with migrations it
 * has to upgrade first: the full bootstrap handles those.
 */
type Lacking = "everything" | "features" | "nothing";

const lackingOf = async (services: DatabaseServices): Promise<Lacking> => {
  try {
    const planned = await explain(services, [
      "generate",
      "--explain",
      "--output",
      "json",
    ]);

    if (planned.status === "no_changes") return "nothing";
    if (planned.status !== "ok") return "everything";
    const statements = planned.statements ?? [];
    if (statements.length === 0) return "nothing";

    return isOnlyFeatureTables(statements) ? "features" : "everything";
  } catch {
    return "everything";
  }
};

/**
 * Applies what the migrations folder has. Where it lacks the tables in the code,
 * a development database gets a new migration; a production one never does.
 * Says something only when somebody has to act.
 */
const prepareDatabase = async (
  ui: Ui,
  services: DatabaseServices,
  config: DrizzleProjectConfig,
  appliesOnly: boolean,
): Promise<void> => {
  const quiet: Ui = ui.interactive
    ? ui
    : {
        ...createSilentUi(ui.verbose),
        warning: text => {
          ui.warning(text);
        },
      };
  const shared: DatabaseServices = {
    ...services,
    // The engine goes on with the same connection, and closes it at the end.
    open: async options => ({
      ...(await services.open(options)),
      close: async () => Promise.resolve(),
    }),
  };

  if (appliesOnly) await applyPendingMigrations(quiet, shared, config);
  else await prepareDevelopmentDatabase(quiet, shared);
};

/**
 * `vitnode setup [file]`: fills a site from one file, through the site's own
 * API in this process. It needs no running server.
 */
export const runSetupCommand = async (
  context: CommandContext,
  options: SetupOptions,
): Promise<number> => {
  const { ui } = context;
  const startedAt = performance.now();

  if (options.help) {
    ui.line((options.helpText ?? "").trimEnd());
  }

  const { root } = requireDatabaseProject(context.cwd);
  const file = resolve(context.cwd, options.file ?? DEFAULT_FILE);
  const label = options.file ?? basename(file);
  const wantsFile = !options.help && !options.example;
  const source = wantsFile ? readSource(file, label) : "";

  if (wantsFile && !options.check) {
    await prepareFeaturePackages({ ...context, cwd: root });
  }
  const services = createDatabaseServices(root);
  // Writes the generated registries the app's config imports.
  const database = await withQuietOutput(ui.verbose, async () =>
    services.drizzleConfig(),
  );
  // Takes seconds in a process of its own, so it runs while the app loads.
  const lacking = wantsFile && !options.check ? lackingOf(services) : null;
  const engine = await withQuietOutput(ui.verbose, async () =>
    loadEngine(root),
  );

  let started = false;
  try {
    if (options.help) {
      ui.line("");
      ui.line("Keys of the file (--example prints one):");
      engine.keys().forEach(([key, description]) => {
        ui.line(`  ${key}: ${description}`);
      });
      ui.line(
        '  comments: list of "Name: text", or plain text by the administrator, with optional replies and reactions. reactions: [Name, Name: love]. Text is Markdown',
      );
      ui.line("");
      ui.line("Names for can: under moderators, and what each allows:");
      engine.permissions().forEach(line => {
        ui.line(`  ${line}`);
      });

      return EXIT_CODE.ok;
    }
    if (options.example) {
      ui.line(engine.example().trimEnd());

      return EXIT_CODE.ok;
    }

    const plan = engine.read({
      authors: await findStartingAuthors(root),
      env: context.env,
      file,
      label,
      source,
    });
    const homeRoot = plan.home === undefined ? null : findHomeRoot(root);
    if (plan.home !== undefined && homeRoot === null) {
      throw new UserError(`home: in ${label} needs a site with src/home.ts.`, {
        hint: "Leave home: out and write the home page in src/routes/_main/index.tsx.",
      });
    }
    if (options.check) {
      ui.line(`${label} is valid. Run vitnode setup to write it to the site.`);

      return EXIT_CODE.ok;
    }

    const isProduction = context.env.NODE_ENV === "production";
    const lacks = (await lacking) ?? "everything";
    await prepareDatabase(
      ui,
      services,
      database,
      isProduction || lacks !== "everything",
    );
    started = true;
    const report = await withQuietOutput(ui.verbose, async () =>
      engine.run(plan, { label }),
    );
    if (lacks === "features" && !isProduction) {
      await prepareDatabase(ui, services, database, false);
    }
    if (plan.home !== undefined && homeRoot !== null) {
      const icons = await loadIconSource(homeRoot);
      const { kept, written } = await writeHome({
        home: plan.home,
        loadIcon: async name => icons?.load(name),
        root: homeRoot,
      });
      if (written.length > 0) report.note(`Wrote ${written.join(", ")}`);
      if (kept.length > 0) {
        report.note(
          `${kept.join(", ")} was changed by hand and stays as it is, so home: in ${label} has no effect. Change the page there`,
        );
      }
    }
    const named = writeNames(
      Object.entries(plan.names).map(([pluginId, name]) => ({
        messages: readMessages(root, pluginId) as PluginName["messages"],
        name,
        pluginId,
      })),
      findHomeRoot(root) ?? root,
    );
    if (named.length > 0) report.note(`Wrote ${named.join(", ")}`);
    renderReport(ui, report, {
      label,
      seconds: ((performance.now() - startedAt) / 1000).toFixed(1),
      webUrl: new URL(context.env.VITNODE_WEB_URL ?? "http://localhost:3000"),
    });

    return EXIT_CODE.ok;
  } catch (error) {
    throw explainError(error, started);
  } finally {
    await engine.close();
  }
};
