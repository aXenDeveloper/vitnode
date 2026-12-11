import { copyFile, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { CreateCliReturn } from "../questions.js";

import { packageJson } from "../helpers/get-package-json.js";

type Options = Pick<
  CreateCliReturn,
  "deploy" | "docker" | "mode" | "monorepo" | "oxlint" | "packageManager"
>;

interface PackageManagerCommands {
  add: string;
  createPlugin: string;
  run: string;
  vitnode: string;
}

const PACKAGE_MANAGER_COMMANDS = {
  bun: {
    add: "bun add",
    createPlugin: "bun create vitnode-app{{TAG}} <name> --plugin",
    run: "bun run",
    vitnode: "bun run vitnode",
  },
  npm: {
    add: "npm install",
    createPlugin: "npm create vitnode-app{{TAG}} <name> -- --plugin",
    run: "npm run",
    vitnode: "npx vitnode",
  },
  pnpm: {
    add: "pnpm add",
    createPlugin: "pnpm create vitnode-app{{TAG}} <name> --plugin",
    run: "pnpm",
    vitnode: "pnpm vitnode",
  },
} satisfies Record<string, PackageManagerCommands>;

const commandsFor = (packageManager: string): PackageManagerCommands =>
  packageManager === "bun" || packageManager === "npm"
    ? PACKAGE_MANAGER_COMMANDS[packageManager]
    : PACKAGE_MANAGER_COMMANDS.pnpm;

const NO_WORKSPACE =
  "This project has no Turborepo workspace (`turbo.json`), and plugins need one: `create-vitnode-app --plugin` and the `vitnode g` generators stop without it. Ask before restructuring the project into a workspace.";

const APP_FILES = (dir: string, withApi: boolean) =>
  [
    `- \`${dir}src/vitnode.config.ts\`: locales, metadata, navigation, theme and front-end plugins (\`buildConfig\`). Read by the browser too.`,
    ...(withApi
      ? [
          `- \`${dir}src/vitnode.api.config.ts\`: API plugins, database and Redis (\`buildApiConfig\`). Server only.`,
        ]
      : []),
    `- \`${dir}src/vitnode.server.config.ts\`: message loaders. Server only.`,
    `- \`${dir}src/routes/\`: TanStack Router file routes. \`${dir}src/locales/app/en.json\`: your own strings.`,
  ].join("\n");

const API_FILES = (dir: string) =>
  [
    `- \`${dir}src/vitnode.api.config.ts\`: API plugins, database and Redis (\`buildApiConfig\`).`,
    `- \`${dir}src/index.ts\`: the server entry.`,
  ].join("\n");

const OWNS_DATABASE = (dir: string) =>
  `- \`${dir}drizzle.config.ts\` and \`${dir}migrations/\`: this app owns the database, so database commands run ${dir === "" ? "in the project root" : `in \`${dir.slice(0, -1)}\``}.`;

const PLUGINS_FOLDER =
  "- `plugins/`: your plugins, one package each (see Plugins below).";

/** The "Project layout" section: which folder holds what, for this shape. */
export const agentsLayout = ({ mode, monorepo }: Options): string => {
  if (mode === "apiMonorepo") {
    return [
      "A Turborepo workspace with two apps: the front end and the API run separately.",
      "",
      "- `apps/web/`: the TanStack Start front end. It calls the API in `apps/api`.",
      APP_FILES("apps/web/", false),
      "- `apps/api/`: the Hono API.",
      API_FILES("apps/api/"),
      OWNS_DATABASE("apps/api/"),
      PLUGINS_FOLDER,
    ].join("\n");
  }

  if (mode === "onlyApi") {
    const dir = monorepo ? "apps/api/" : "";

    return [
      monorepo
        ? "A Turborepo workspace with one app: the Hono API in `apps/api`. There is no front end, so skip the Front end section below."
        : "A Hono API with no front end, so skip the Front end section below.",
      "",
      API_FILES(dir),
      OWNS_DATABASE(dir),
      monorepo ? PLUGINS_FOLDER : `\n${NO_WORKSPACE}`,
    ].join("\n");
  }

  const dir = monorepo ? "apps/web/" : "";

  return [
    monorepo
      ? "A Turborepo workspace with one app in `apps/web`: the TanStack Start front end with the Hono API mounted inside it at `/api`."
      : "One app: the TanStack Start front end with the Hono API mounted inside it at `/api`.",
    "",
    APP_FILES(dir, true),
    OWNS_DATABASE(dir),
    monorepo ? PLUGINS_FOLDER : `\n${NO_WORKSPACE}`,
  ].join("\n");
};

/** The "Commands" section: the scripts this project's `package.json` has. */
export const agentsScripts = ({
  deploy,
  docker,
  mode,
  monorepo,
  oxlint,
  packageManager,
}: Options): string => {
  const { run } = commandsFor(packageManager);
  const workspace = monorepo === true || mode === "apiMonorepo";
  const url = {
    apiMonorepo: "http://localhost:3000 (the API on http://localhost:8000)",
    onlyApi: "http://localhost:8000",
    singleApp: "http://localhost:3000",
  }[mode];
  // A standalone Bun API runs its sources: it has no build step.
  const hasBuild = workspace || mode !== "onlyApi" || deploy !== "bun";

  return [
    workspace
      ? "Run these from the workspace root:"
      : "Run these from the project root:",
    "",
    `- \`${run} dev\`: start development on ${url}. It prepares the database first: generates and applies pending migrations, then seeds.`,
    ...(hasBuild ? [`- \`${run} build\`: build for production.`] : []),
    deploy === "cloudflare"
      ? `- \`${run} preview\`: run the built Worker locally. \`${run} deploy:cloudflare\` deploys it.`
      : `- \`${run} start\`: start the production server.`,
    ...(workspace
      ? [`- \`${run} build:plugins\`: build every plugin in \`plugins/\`.`]
      : []),
    `- \`${run} db:migrate\`: generate and apply migrations in one step.`,
    ...(oxlint
      ? [
          `- \`${run} lint\`, \`${run} lint:fix\` and \`${run} format\`: Oxlint and Oxfmt.`,
        ]
      : []),
    ...(docker
      ? [`- \`${run} docker:dev\`: start PostgreSQL and Redis in Docker.`]
      : []),
  ].join("\n");
};

/**
 * Writes `AGENTS.md` (filled in for this project's shape and package manager)
 * and `CLAUDE.md`, which imports it, into the project root.
 */
export const createAgentsFiles = async ({
  root,
  templatePath,
  ...options
}: Options & { root: string; templatePath: string }) => {
  const commands = commandsFor(options.packageManager);
  const tag = packageJson.version?.includes("canary") ? "@canary" : "";
  const template = await readFile(
    join(templatePath, "agents", "AGENTS.md"),
    "utf-8",
  );

  const content = template
    .replace("{{LAYOUT}}", agentsLayout(options))
    .replace("{{SCRIPTS}}", agentsScripts(options))
    .replaceAll("{{CREATE_PLUGIN}}", commands.createPlugin)
    .replaceAll("{{VITNODE}}", commands.vitnode)
    .replaceAll("{{RUN}}", commands.run)
    .replaceAll("{{ADD}}", commands.add)
    .replaceAll("{{TAG}}", tag);

  await writeFile(join(root, "AGENTS.md"), content);
  await copyFile(
    join(templatePath, "agents", "CLAUDE.md"),
    join(root, "CLAUDE.md"),
  );
};
