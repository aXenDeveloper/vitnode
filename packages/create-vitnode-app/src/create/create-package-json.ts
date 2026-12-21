import { writeFile } from "fs/promises";
import { join } from "path";

import type { PackageJSON } from "../helpers/packages-json.js";
import type { CreateCliReturn, DeployTarget } from "../questions.js";
import type { OfficialPluginId } from "./official-plugins.js";

import { getAvailablePackageManagers } from "../helpers/get-available-package-managers.js";
import { getVitnodePackageVersion } from "../helpers/get-vitnode-package-version.js";
import { supportedNodeRange } from "../helpers/node-version.js";
import { withIf } from "../helpers/with-If.js";
import { OFFICIAL_PLUGINS } from "./official-plugins.js";
import { versionsPackageJson } from "./package-versions.js";

type Mode = CreateCliReturn["mode"];

const engines = { node: supportedNodeRange };

const writeJson = async (path: string, data: unknown) =>
  writeFile(path, JSON.stringify(data, null, 2));

const paths = (root: string) => ({
  root,
  api: join(root, "apps", "api"),
  web: join(root, "apps", "web"),
});

/** What a generated app or API runs on: `node`, or `bun` for `--deploy bun`. */
type Runtime = "bun" | "node";

export const runtimeOf = (deploy: DeployTarget): Runtime =>
  deploy === "bun" ? "bun" : "node";

/**
 * The app's Vite-driven commands. On Bun they run under `bun --bun`, so Vite,
 * Nitro and TanStack Start themselves run on Bun, as Bun's TanStack Start
 * guide does; `vitnode start` then starts the `bun` preset's output with Bun.
 */
const viteCommand = (command: "build" | "dev", runtime: Runtime): string =>
  runtime === "bun" ? `bun --bun vitnode ${command}` : `vitnode ${command}`;

/**
 * Shared blocks
 */
const oxlintScripts = {
  lint: "oxlint --type-aware",
  "lint:fix": "oxlint --type-aware --fix",
};
const formatScripts = {
  format: "oxfmt",
};
const oxcDevDeps = {
  oxfmt: versionsPackageJson.oxfmt,
  oxlint: versionsPackageJson.oxlint,
  "oxlint-tsgolint": versionsPackageJson.oxlintTsgolint,
};
const i18nCommands = [
  "i18n:create",
  "i18n:check",
  "i18n:delete",
  "i18n:update",
  "i18n:update:ai",
] as const;
/** `i18n:update:ai` → `vitnode i18n update-ai`: the script keeps its name. */
export const i18nCliCommand = (script: (typeof i18nCommands)[number]) =>
  `vitnode i18n ${script.slice("i18n:".length).replace(":", "-")}`;

const i18nScripts = Object.fromEntries(
  i18nCommands.map(command => [command, i18nCliCommand(command)]),
);

const runScript = (pm: string, script: string) =>
  pm === "npm" ? `npm run ${script} --` : `${pm} run ${script}`;

const i18nRootScripts = (pm: string, appDir: string) =>
  Object.fromEntries(
    i18nCommands.map(command => [
      command,
      `cd ${appDir} && ${runScript(pm, command)}`,
    ]),
  );

const dockerDevScript = (appName: string) =>
  `docker compose -f ./docker-compose.yml -p ${appName}-vitnode-dev up -d`;

/**
 * The root of a generated monorepo.
 *
 * `dev` is a single `turbo dev`. What has to happen first - building the
 * plugins an app imports, and the database bootstrap - is declared as the
 * `dev` task's `dependsOn` in `turbo.json` (see `turbo-config.ts`), so Turbo
 * plans it as one graph.
 *
 * The bootstrap is one sequence point for the whole workspace: every
 * `dev` task waits for the `db:prepare` of the package that owns the schema
 * (the API, or the single app that mounts it). The web app of a split
 * deployment declares no such script and never owns migrations.
 *
 * `-- --no-db-prepare` reaches every package's `vitnode dev`: Turbo has just
 * prepared the database, so the app that owns it does not do it a second time
 * on start. Only this script passes the flag.
 */
export const rootScripts = (
  enableOxlint: boolean,
  enableDocker: boolean,
  appName: string,
  pm: string,
  i18nAppDir: string,
) => ({
  "db:migrate": "turbo db:migrate",
  "db:prepare": "turbo db:prepare",
  "build:plugins": "turbo build:plugins",
  dev: "turbo dev -- --no-db-prepare",
  build: "turbo build",
  start: "turbo start",
  ...i18nRootScripts(pm, i18nAppDir),
  ...withIf(enableOxlint, {
    lint: "turbo lint",
    "lint:fix": "turbo lint:fix",
    ...formatScripts,
  }),
  ...withIf(enableDocker, { "docker:dev": dockerDevScript(appName) }),
});

/**
 * The API app, which owns the database in every shape that has one.
 *
 * `dev` runs the bootstrap itself (`vitnode dev` does, for a project that owns
 * a schema): `cd apps/api && pnpm dev` and `turbo dev --filter=api` are both
 * things people do, and neither goes through the root script. An app that
 * reads a schema is responsible for having one. Started from the root script
 * it is told the workspace already did (`--no-db-prepare`) and skips it.
 *
 * Where the bootstrap does run twice - `turbo dev --filter=api` waits for
 * `db:prepare` and the app then runs its own - that is safe *because* of
 * `withMigrationLock`: the second run waits for the first, then finds nothing
 * pending. Without that lock two gates in one monorepo race on
 * `CREATE SCHEMA IF NOT EXISTS drizzle` and one of them fails - measured, not
 * theorised. See `@vitnode/api`'s `scripts/prepare-database.ts`.
 */
export const apiScripts = (
  pm: string,
  oxlint: boolean,
  docker: boolean,
  onlyApi: boolean,
  appName: string,
  runtime: Runtime = pm === "bun" ? "bun" : "node",
) => {
  return {
    "db:migrate": "vitnode migrate",
    "db:prepare": "vitnode db:prepare",
    // `vitnode` follows the project's runtime (`vitnode.runtime`): on Bun it
    // runs `bun --watch` and starts `src/index.ts` directly, so there is
    // nothing to build.
    dev: "vitnode dev",
    ...(runtime === "bun" ? {} : { build: "vitnode build" }),
    start: "vitnode start",
    "dev:email": "email dev --dir src/emails",
    ...i18nScripts,
    ...withIf(oxlint, oxlintScripts),
    ...withIf(oxlint && onlyApi, formatScripts),
    ...withIf(docker && onlyApi, { "docker:dev": dockerDevScript(appName) }),
  };
};

/**
 * The single app: a TanStack Start site with the Hono API mounted inside it.
 *
 * `dev`, `build` and `start` are the VitNode CLI, which drives Vite through its
 * JavaScript API and starts the plain Node entry a Start build emits
 * (`.output/server/index.mjs`) - nothing beyond Node is needed to run it.
 *
 * **This shape owns a database.** It ships `drizzle.config.ts`, a `migrations/`
 * directory and `vitnode.api.config.ts`, and it serves `/api/*` from its own
 * process - so it is the schema's owner as much as a standalone API app is, and
 * `vitnode dev` runs the database bootstrap before Vite starts.
 *
 * That line went missing in Stage 17 and it is the regression this file was
 * fixed for. The reasoning at the time was correct about the half it was looking
 * at: `init` also copied every installed plugin's pages into the host app, and a
 * plugin's routes are compiled into `src/generated/plugin-routes.gen.ts` by the app's own
 * Vite plugin now - so the *plugin* half of `init` really had nothing left to
 * do. But
 * `init` had a second responsibility nobody was auditing, and dropping the whole
 * command dropped it too: apply pending migrations and seed the roles,
 * languages and permissions a VitNode installation cannot answer a request
 * without. A fresh clone then started Vite against an empty database.
 *
 * `vitnode db:prepare` is that half, under a name that says only what it does.
 * It never touches a plugin page - see `@vitnode/core/framework/vite`.
 */
export const singleAppScripts = (
  oxlint: boolean,
  docker: boolean,
  appName: string,
  deploy: DeployTarget = "node",
) => ({
  "db:migrate": "vitnode migrate",
  "db:prepare": "vitnode db:prepare",
  dev: viteCommand("dev", runtimeOf(deploy)),
  "dev:email": "email dev --dir src/emails",
  build: viteCommand("build", runtimeOf(deploy)),
  // A Cloudflare build is a Worker, not a Node entry: run it in workerd with
  // Wrangler instead. `deploy` is a pnpm built-in, hence the longer names.
  ...(deploy === "cloudflare"
    ? {
        preview: "wrangler dev",
        "deploy:cloudflare": "wrangler deploy",
        "check:cloudflare":
          "wrangler deploy --dry-run --outdir .output/wrangler-dry-run",
      }
    : { start: "vitnode start" }),
  ...i18nScripts,
  ...withIf(oxlint, { ...oxlintScripts, ...formatScripts }),
  ...withIf(docker, { "docker:dev": dockerDevScript(appName) }),
});

export const webScripts = (oxlint: boolean, runtime: Runtime = "node") => ({
  dev: viteCommand("dev", runtime),
  build: viteCommand("build", runtime),
  start: "vitnode start",
  ...i18nScripts,
  ...withIf(oxlint, oxlintScripts),
});

/**
 * Dependency builders
 */
const rootDevDeps = (oxlint: boolean) => ({
  "@types/node": versionsPackageJson.typesNode,
  "@vitnode/config": "",
  ...withIf(oxlint, oxcDevDeps),
  turbo: versionsPackageJson.turbo,
  typescript: versionsPackageJson.typescript,
  zod: versionsPackageJson.zod,
});

/**
 * What the API imports at runtime - a production install (a Docker image,
 * `npm ci --omit=dev`) has nothing else. `@hono/node-server` serves the Node
 * API; on Bun, Bun serves it through `@hono/bun`.
 */
const apiDeps = (runtime: Runtime) => ({
  ...(runtime === "bun"
    ? { "@hono/bun": versionsPackageJson.honoBun }
    : { "@hono/node-server": "^2.0" }),
  "@hono/zod-openapi": versionsPackageJson.honoZodOpenapi,
  "@vitnode/api": "", // filled dynamically
  dotenv: versionsPackageJson.dotenv,
  "drizzle-kit": versionsPackageJson.drizzleKit,
  "drizzle-orm": versionsPackageJson.drizzleOrm,
  hono: versionsPackageJson.hono,
  react: versionsPackageJson.react,
  "react-dom": versionsPackageJson.reactDom,
  "react-email": versionsPackageJson.reactEmail,
  ws: versionsPackageJson.ws,
  zod: versionsPackageJson.zod,
});

const apiDevDeps = (oxlint: boolean, runtime: Runtime) => ({
  "@react-email/ui": versionsPackageJson.reactEmailUi,
  ...(runtime === "bun" ? { "@types/bun": versionsPackageJson.typesBun } : {}),
  "@types/node": versionsPackageJson.typesNode,
  "@types/react": versionsPackageJson.typesReact,
  "@types/react-dom": versionsPackageJson.typesReactDom,
  cn: versionsPackageJson.cn,
  "@vitnode/config": "",
  ...withIf(oxlint, oxcDevDeps),
  // What `vitnode build` compiles a Node API with; Bun runs the sources.
  ...(runtime === "bun" ? {} : { tsdown: versionsPackageJson.tsdown }),
  tsx: versionsPackageJson.tsx,
  typescript: versionsPackageJson.typescript,
});

const tanstackWebDeps = {
  "@fontsource-variable/geist": versionsPackageJson.fontsourceGeist,
  "@fontsource-variable/geist-mono": versionsPackageJson.fontsourceGeistMono,
  "@tailwindcss/vite": versionsPackageJson.tailwindVite,
  "@tanstack/react-form": versionsPackageJson.tanstackReactForm,
  "@tanstack/react-query": versionsPackageJson.tanstackReactQuery,
  "@tanstack/react-router": versionsPackageJson.tanstackReactRouter,
  "@tanstack/react-router-ssr-query":
    versionsPackageJson.tanstackRouterSsrQuery,
  "@tanstack/react-start": versionsPackageJson.tanstackReactStart,
  "@vitnode/core": "",
  "@phosphor-icons/react": versionsPackageJson.phosphor,
  nitro: versionsPackageJson.nitro,
  react: versionsPackageJson.react,
  "react-dom": versionsPackageJson.reactDom,
  sonner: versionsPackageJson.sonner,
  tailwindcss: versionsPackageJson.tailwind,
  tslib: versionsPackageJson.tslib,
  "use-intl": versionsPackageJson.useIntl,
  zod: versionsPackageJson.zod,
};

const singleAppDeps = {
  ...tanstackWebDeps,
  "@vitnode/api": "",
  "@hono/zod-openapi": versionsPackageJson.honoZodOpenapi,
  "drizzle-kit": versionsPackageJson.drizzleKit,
  "drizzle-orm": versionsPackageJson.drizzleOrm,
  hono: versionsPackageJson.hono,
  "react-email": versionsPackageJson.reactEmail,
  shadcn: versionsPackageJson.shadcn,
};

const tanstackWebDevDeps = {
  "@tanstack/devtools-vite": versionsPackageJson.tanstackDevtoolsVite,
  "@types/node": versionsPackageJson.typesNode,
  "@types/react": versionsPackageJson.typesReact,
  "@types/react-dom": versionsPackageJson.typesReactDom,
  cn: versionsPackageJson.cn,
  "@vitejs/plugin-react": versionsPackageJson.viteReact,
  "@vitnode/config": "",
  "tw-animate-css": versionsPackageJson.twAnimateCss,
  typescript: versionsPackageJson.typescript,
  vite: versionsPackageJson.vite,
};

const singleAppDevDeps = (oxlint: boolean, deploy: DeployTarget) => ({
  ...tanstackWebDevDeps,
  "@react-email/ui": versionsPackageJson.reactEmailUi,
  ...withIf(oxlint, oxcDevDeps),
  turbo: versionsPackageJson.turbo,
  ...withIf(deploy === "cloudflare", {
    wrangler: versionsPackageJson.wrangler,
  }),
});

const webDeps = {
  ...tanstackWebDeps,
  shadcn: versionsPackageJson.shadcn,
};

/**
 * The web workspace of a split deployment imports no API code of its own -
 * core does, as its dependency - but it runs the `vitnode` CLI, which ships in
 * `@vitnode/api`. A binary is only linked for a direct dependency.
 */
const webDevDeps = (oxlint: boolean) => ({
  ...tanstackWebDevDeps,
  "@vitnode/api": "",
  "class-variance-authority": versionsPackageJson.cva,
  ...withIf(oxlint, oxcDevDeps),
});

/**
 * Main
 */
export const createPackageJSON = async ({
  appName,
  deploy = "node",
  packageManager,
  root,
  oxlint,
  docker,
  mode,
  monorepo,
  plugins,
}: {
  appName: string;
  deploy?: DeployTarget;
  docker?: boolean;
  mode: Mode;
  monorepo?: boolean;
  oxlint: boolean;
  packageManager: string;
  plugins: readonly OfficialPluginId[];
  root: string;
}) => {
  const vitnodeVersionRange = await getVitnodePackageVersion();
  // Every package that holds a VitNode config registers the plugins, so each
  // one depends on them.
  const pluginDeps = Object.fromEntries(
    plugins.map(id => [OFFICIAL_PLUGINS[id].packageName, vitnodeVersionRange]),
  );
  const pmVersions = await getAvailablePackageManagers();
  const pmSpec = `${packageManager}@${pmVersions[packageManager]}`;
  const p = paths(root);

  const runtime = runtimeOf(deploy);
  const isApiMonorepo = mode === "apiMonorepo" || !!monorepo;
  const isOnlyApi = mode === "onlyApi";
  const isSingleApp = mode === "singleApp";

  // 1) Root package.json (for monorepo/apiMonorepo)
  if (isApiMonorepo) {
    const rootPkg: PackageJSON = {
      name: appName,
      private: true,
      engines,
      scripts: rootScripts(
        oxlint,
        !!docker,
        appName,
        packageManager,
        isSingleApp ? "apps/web" : "apps/api",
      ),
      devDependencies: {
        ...rootDevDeps(oxlint),
        "@vitnode/config": vitnodeVersionRange,
      },
      packageManager: pmSpec,
      workspaces: ["apps/*", "plugins/*"],
    };

    await writeJson(join(p.root, "package.json"), rootPkg);
  }

  // 2) API package.json (shared by onlyApi and apiMonorepo)
  const apiPkg: PackageJSON = {
    name: isApiMonorepo ? "api" : appName,
    version: "0.1.0",
    private: true,
    type: "module",
    engines,
    scripts: apiScripts(
      packageManager,
      oxlint,
      !!docker,
      mode === "onlyApi",
      appName,
      runtime,
    ),
    dependencies: {
      ...apiDeps(runtime),
      "@vitnode/api": vitnodeVersionRange,
      ...pluginDeps,
    },
    devDependencies: {
      ...apiDevDeps(oxlint, runtime),
      "@vitnode/config": vitnodeVersionRange,
    },
    vitnode: { runtime },
  };

  // 3) Single app (TanStack Start + the Hono API inside one app)
  if (isSingleApp) {
    const singlePkg: PackageJSON = {
      name: monorepo ? "web" : appName,
      version: "0.1.0",
      private: true,
      type: "module",
      engines,
      scripts: singleAppScripts(oxlint, !!docker, appName, deploy),
      dependencies: {
        ...singleAppDeps,
        "@vitnode/api": vitnodeVersionRange,
        "@vitnode/core": vitnodeVersionRange,
        ...pluginDeps,
      },
      devDependencies: {
        ...singleAppDevDeps(oxlint, deploy),
        "@vitnode/config": vitnodeVersionRange,
      },
      packageManager: pmSpec,
      vitnode: { runtime },
    };

    await writeJson(join(monorepo ? p.web : p.root, "package.json"), singlePkg);
  }

  // 4) apiMonorepo: write API + WEB
  if (mode === "apiMonorepo") {
    await writeJson(join(p.api, "package.json"), apiPkg);

    const webPkg: PackageJSON = {
      name: "web",
      version: "0.1.0",
      private: true,
      type: "module",
      engines,
      scripts: webScripts(oxlint, runtime),
      dependencies: {
        ...webDeps,
        "@vitnode/api": vitnodeVersionRange,
        "@vitnode/core": vitnodeVersionRange,
        ...pluginDeps,
      },
      devDependencies: {
        ...webDevDeps(oxlint),
        "@vitnode/config": vitnodeVersionRange,
      },
      vitnode: { runtime },
    };

    await writeJson(join(p.web, "package.json"), webPkg);
  }

  // 5) onlyApi: write API (in root or in monorepo structure if requested)
  if (isOnlyApi) {
    await writeJson(join(monorepo ? p.api : p.root, "package.json"), apiPkg);
  }
};
