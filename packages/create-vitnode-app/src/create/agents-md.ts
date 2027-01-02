import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { CreateCliReturn } from "../questions.js";

import { packageJson } from "../helpers/get-package-json.js";
import { OFFICIAL_PLUGIN_IDS } from "./official-plugins.js";
import { commandsFor } from "./package-manager-commands.js";
import { hasStartScript } from "./start-script.js";

export type AgentsOptions = Pick<
  CreateCliReturn,
  | "deploy"
  | "docker"
  | "mode"
  | "monorepo"
  | "oxlint"
  | "packageManager"
  | "plugins"
  | "port"
  | "skills"
>;

const NO_WORKSPACE =
  "There is no Turborepo workspace (`turbo.json`) here. `create-vitnode-app --plugin`, which makes a plugin package in `plugins/`, needs one. Ask before you restructure the project.";

const APP_FILES = (dir: string, withApi: boolean) =>
  [
    `- \`${dir}src/routes/\`: pages as TanStack Router files. \`_main/index.tsx\` is the home page, \`_main.tsx\` the public layout.`,
    `- \`${dir}src/components/\`: \`site-header.tsx\`, \`main-footer.tsx\`, \`logo.tsx\`.`,
    `- \`${dir}src/styles.css\`: the brand color (\`--brand\`) and your own CSS.`,
    `- \`${dir}src/vitnode.config.ts\`: site name, menus, languages and the plugins' front ends.`,
    ...(withApi
      ? [
          `- \`${dir}src/vitnode.api.config.ts\`: the plugins' APIs, database and cron. Server only.`,
        ]
      : []),
    `- \`${dir}src/locales/app/en.json\`: texts of the header and footer.`,
  ].join("\n");

const API_FILES = (dir: string) =>
  [
    `- \`${dir}src/vitnode.api.config.ts\`: the plugins' APIs, database and cron.`,
    `- \`${dir}src/index.ts\`: the server entry.`,
  ].join("\n");

const OWNS_DATABASE = (dir: string) =>
  `- \`${dir}migrations/\`: database migrations. ${dir === "" ? "Run `vitnode` commands in the project root" : `Run \`vitnode\` commands in \`${dir.slice(0, -1)}\``}.`;

const PLUGINS_FOLDER = (createPlugin: string) =>
  `- \`plugins/<name>/\`: your own plugins. Create one from the root with \`${createPlugin}\`: it is registered, installed and built for you. Pages are in \`src/routes.ts\`, API routes in \`src/api/modules/\`, tables in \`src/database/\`, texts in \`src/locales/en.json\`.`;

/** The "Layout" section: which folder holds what, for this shape. */
const agentsLayout = ({
  mode,
  monorepo,
  packageManager,
}: AgentsOptions): string => {
  const plugins = PLUGINS_FOLDER(commandsFor(packageManager).createPlugin);
  if (mode === "apiMonorepo") {
    return [
      "A Turborepo workspace: the site in `apps/web` calls the API in `apps/api`.",
      "",
      APP_FILES("apps/web/", false),
      API_FILES("apps/api/"),
      OWNS_DATABASE("apps/api/"),
      plugins,
    ].join("\n");
  }

  if (mode === "onlyApi") {
    const dir = monorepo ? "apps/api/" : "";

    return [
      monorepo
        ? "A Turborepo workspace with one app, the Hono API in `apps/api`. There is no front end."
        : "A Hono API with no front end.",
      "",
      API_FILES(dir),
      OWNS_DATABASE(dir),
      ...(monorepo ? [plugins] : ["", NO_WORKSPACE]),
    ].join("\n");
  }

  const dir = monorepo ? "apps/web/" : "";

  return [
    monorepo
      ? "A Turborepo workspace with one app in `apps/web`: the site, with the API mounted at `/api`."
      : "One app: the site, with the API mounted at `/api`.",
    "",
    APP_FILES(dir, true),
    OWNS_DATABASE(dir),
    ...(monorepo ? [plugins] : ["", NO_WORKSPACE]),
  ].join("\n");
};

/** Where the app answers once it runs. */
export const appUrl = ({
  mode,
  port,
}: Pick<AgentsOptions, "mode" | "port">): string =>
  `http://localhost:${String(port ?? (mode === "onlyApi" ? 8000 : 3000))}`;

/** A standalone Bun API runs its sources: it has no build step. */
const hasBuild = ({ deploy, mode, monorepo }: AgentsOptions): boolean =>
  monorepo === true || mode !== "onlyApi" || deploy !== "bun";

/** The command, or the two, that serve the production build. */
export const startCommand = (options: AgentsOptions): string => {
  const { run } = commandsFor(options.packageManager);
  if (hasStartScript(options)) return "`./start.sh`";
  const start = options.deploy === "cloudflare" ? "preview" : "start";

  return hasBuild(options)
    ? `\`${run} build\`, then \`${run} ${start}\`,`
    : `\`${run} ${start}\``;
};

/** The commands this project's root `package.json` has. */
const agentsScripts = (options: AgentsOptions): string => {
  const { deploy, docker, oxlint, packageManager } = options;
  const { run } = commandsFor(packageManager);

  return [
    `- \`${run} dev\`: development server with hot reload. It creates and applies migrations first.`,
    ...(hasStartScript(options)
      ? [
          "- `./start.sh`: production server. It builds when sources changed and applies migrations first.",
        ]
      : hasBuild(options)
        ? [`- \`${run} build\`: production build.`]
        : []),
    ...(deploy === "cloudflare"
      ? [
          `- \`${run} preview\` runs the built Worker locally, \`${run} deploy:cloudflare\` deploys it.`,
        ]
      : []),
    ...(docker
      ? [`- \`${run} docker:dev\`: start PostgreSQL and Redis first.`]
      : []),
    ...(oxlint ? [`- \`${run} lint:fix\` and \`${run} format\`.`] : []),
  ].join("\n");
};

/** The files that hold the settings, as Markdown code. */
export const envFileOf = ({ mode, monorepo }: AgentsOptions): string => {
  if (mode === "apiMonorepo") return "`apps/api/.env` and `apps/web/.env`";
  if (!monorepo) return "`.env`";

  return mode === "onlyApi" ? "`apps/api/.env`" : "`apps/web/.env`";
};

/** Fills in the placeholders every agent template can use. */
const renderTemplate = (template: string, options: AgentsOptions): string => {
  const commands = commandsFor(options.packageManager);

  return Object.entries({
    ENV: envFileOf(options),
    LAYOUT: agentsLayout(options),
    RUN: commands.run,
    SCRIPTS: agentsScripts(options),
    START: startCommand(options),
    URL: appUrl(options),
    VITNODE: commands.vitnode,
    // Last: the command that creates a plugin contains it.
    TAG: packageJson.version?.includes("canary") ? "@canary" : "",
  }).reduce(
    (content, [name, value]) => content.replaceAll(`{{${name}}}`, () => value),
    template,
  );
};

/** Keeps `<!-- forum --> … <!-- /forum -->` only in an app with that part. */
const keepBlocks = (
  template: string,
  { mode, plugins }: AgentsOptions,
): string =>
  Object.entries({
    ...Object.fromEntries(
      OFFICIAL_PLUGIN_IDS.map(id => [id, plugins.includes(id)]),
    ),
    single: mode === "singleApp",
    web: mode !== "onlyApi",
  }).reduce(
    (content, [id, keep]) =>
      content.replaceAll(
        new RegExp(`<!-- ${id} -->\\n([\\s\\S]*?)<!-- /${id} -->\\n`, "g"),
        (_, block: string) => (keep ? block : ""),
      ),
    template,
  );

const agentTemplate = async (
  templatePath: string,
  name: string,
  options: AgentsOptions,
): Promise<string> =>
  renderTemplate(
    keepBlocks(
      await readFile(join(templatePath, "agents", name), "utf-8"),
      options,
    ),
    options,
  ).trim();

/**
 * How to fill, style, extend and check the app: the middle of `AGENTS.md`, and
 * what `create-vitnode-app --help` shows a coding agent before there is an app.
 */
export const guideText = async (
  templatePath: string,
  options: AgentsOptions,
): Promise<string> => await agentTemplate(templatePath, "guide.md", options);

/**
 * Writes `AGENTS.md`, filled in for this project's shape and package manager,
 * into the project root, and a `CLAUDE.md` that loads it, unless the project
 * skills are for other agents only.
 */
export const createAgentsFiles = async ({
  root,
  templatePath,
  ...options
}: AgentsOptions & { root: string; templatePath: string }) => {
  const [agents, guide] = await Promise.all([
    agentTemplate(templatePath, "AGENTS.md", options),
    guideText(templatePath, options),
  ]);

  await writeFile(
    join(root, "AGENTS.md"),
    `${agents.replace("{{GUIDE}}", () => guide)}\n`,
  );
  if (options.skills.length === 0 || options.skills.includes("claude")) {
    await writeFile(
      join(root, "CLAUDE.md"),
      `${await agentTemplate(templatePath, "CLAUDE.md", options)}\n`,
    );
  }
};
