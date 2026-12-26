import { spinner as createSpinner, log } from "@clack/prompts";
import { existsSync } from "node:fs";
import { cp, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import color from "picocolors";

import type { InitGitResult } from "../helpers/init-git.js";
import type { CreateCliReturn } from "../questions.js";

import { generateInitialMigration } from "../helpers/generate-initial-migration.js";
import { getAvailablePackageManagers } from "../helpers/get-available-package-managers.js";
import { initGitRepository } from "../helpers/init-git.js";
import { installDependencies } from "../helpers/install-dependencies.js";
import { isFolderEmpty } from "../helpers/is-folder-empty.js";
import { createAgentsFiles } from "./agents-md.js";
import { createDockerFiles } from "./create-docker.js";
import { createPackageJSON } from "./create-package-json.js";
import { createReadme } from "./create-readme.js";
import { addOfficialPlugins } from "./official-plugins.js";
import { gateDevOnDatabase } from "./turbo-config.js";
import { createSkills } from "./write-skills.js";

const GIT_WARNINGS: Record<Exclude<InitGitResult, "created">, string> = {
  "already-in-repository":
    "Skipped git setup - the project already lives inside a git repository.",
  failed:
    'Couldn’t initialize a git repository. Run "git init" in the project yourself once git is configured.',
  "git-unavailable":
    'Git isn’t installed, so no repository was created. Run "git init" in the project after installing git.',
};

/**
 * A Cloudflare Worker name from the project name: lowercase letters, digits
 * and dashes, at most 63 characters.
 */
export const workerNameOf = (appName: string): string =>
  appName
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63) || "vitnode";

/** The `nitro()` line of the templates' `vite.config.ts`. */
const NITRO_PLUGIN_LINE =
  "    nitro({ rollupConfig: { external: [/^@sentry\\//] } }),";

const BUN_NITRO_PLUGIN = `    nitro({
      // Built for Bun: the server runs on Bun.serve, and \`vitnode start\`
      // starts it with Bun.
      preset: "bun",
      rollupConfig: { external: [/^@sentry\\//] },
    }),`;

const CLOUDFLARE_GITIGNORE = `
# Cloudflare (Wrangler)
.wrangler
.dev.vars*
!.dev.vars.example
`;

export const createVitNode = async ({
  root,
  appName,
  deploy,
  packageManager,
  oxlint,
  git,
  install,
  docker,
  mode,
  monorepo: wantsMonorepo,
  plugins,
  skills,
}: CreateCliReturn & {
  appName: string;
  root: string;
}) => {
  const templatePath = fileURLToPath(
    new URL("../../../copy-of-vitnode-app", import.meta.url),
  );
  if (!existsSync(templatePath)) {
    log.error(
      `${color.red("Error!")} Template path ${color.cyan(templatePath)} does not exist.`,
    );
    process.exit(1);
  }

  await mkdir(root, { recursive: true });
  if (!isFolderEmpty(root, appName)) {
    process.exit(1);
  }

  // Started after the checks above: a clack spinner owns its terminal line, so
  // what `isFolderEmpty` prints would land on it, and a spinner still running
  // at `process.exit` reports itself as cancelled.
  const spinner = createSpinner();
  spinner.start(
    `Creating a new VitNode app in ${color.green(root)}. Using ${color.green(packageManager)}...`,
  );

  const monorepo = !!wantsMonorepo || mode === "apiMonorepo";
  const hasApi = mode !== "singleApp";
  const hasWeb = mode !== "onlyApi";
  const apiDir = monorepo ? join(root, "apps", "api") : root;
  const webDir = monorepo ? join(root, "apps", "web") : root;

  spinner.message("Copying files...");
  await cp(join(templatePath, ".vscode"), join(root, ".vscode"), {
    recursive: true,
  });
  if (hasWeb) {
    await cp(join(templatePath, "root"), webDir, { recursive: true });
  }

  if (mode === "singleApp") {
    // An overlay of API-specific files, so it goes over `root`, never beside it.
    await cp(join(templatePath, "api-single-app"), webDir, {
      recursive: true,
    });

    // Cloudflare Workers: the Worker preset, the realtime hub's Wrangler
    // config and a per-request database client, over the same app.
    if (deploy === "cloudflare") {
      await cp(join(templatePath, "cloudflare"), webDir, { recursive: true });

      const wranglerPath = join(webDir, "wrangler.jsonc");
      await writeFile(
        wranglerPath,
        (await readFile(wranglerPath, "utf-8")).replace(
          "{{WORKER_NAME}}",
          workerNameOf(appName),
        ),
      );

      const gitignorePath = join(webDir, ".gitignore_template");
      await writeFile(
        gitignorePath,
        (await readFile(gitignorePath, "utf-8")) + CLOUDFLARE_GITIGNORE,
      );
    }
  }

  if (hasApi) {
    await cp(join(templatePath, "api"), apiDir, { recursive: true });
    if (!monorepo) {
      await cp(
        join(templatePath, "monorepo", "apps", "api", ".env.example"),
        join(apiDir, ".env.example"),
      );
    }
    if (deploy === "bun") {
      await cp(join(templatePath, "api-bun"), apiDir, { recursive: true });
    }
  }

  if (monorepo) {
    const workspacePath = join(templatePath, "monorepo");
    // `apps` holds the env files of a separate API and web app. A single app
    // already has its own, and an API alone has no web app.
    const skipped =
      mode === "singleApp"
        ? join(workspacePath, "apps")
        : mode === "onlyApi"
          ? join(workspacePath, "apps", "web")
          : null;
    await cp(workspacePath, root, {
      filter: source => source !== skipped,
      recursive: true,
    });

    // The package names `createPackageJSON` gives the two apps.
    await gateDevOnDatabase({
      databaseOwner: hasApi ? "api" : "web",
      root,
    });
  }

  if (deploy === "bun" && hasWeb) {
    const viteConfigPath = join(webDir, "vite.config.ts");
    const viteConfig = await readFile(viteConfigPath, "utf-8");
    const withBunPreset = viteConfig.replace(
      NITRO_PLUGIN_LINE,
      BUN_NITRO_PLUGIN,
    );
    if (withBunPreset === viteConfig) {
      throw new Error(
        `Couldn’t set Nitro's bun preset in ${viteConfigPath}: the template's nitro() call changed.`,
      );
    }
    await writeFile(viteConfigPath, withBunPreset);
  }

  if (oxlint) {
    spinner.message("Copying Oxlint & Oxfmt files...");
    if (hasApi) {
      await cp(join(templatePath, "oxlint"), apiDir, { recursive: true });
    }
    if (hasWeb) {
      await cp(join(templatePath, "oxlint-react"), webDir, {
        recursive: true,
      });
    }
  }

  spinner.message("Renaming special files...");
  for (const dir of new Set([apiDir, root, webDir])) {
    const template = join(dir, ".gitignore_template");
    if (existsSync(template)) await rename(template, join(dir, ".gitignore"));
  }

  if (plugins.length > 0) {
    spinner.message("Registering plugins...");
    await addOfficialPlugins({ mode, monorepo, plugins, root });
  }

  spinner.message("Writing AGENTS.md for AI coding agents...");
  await createAgentsFiles({
    root,
    templatePath,
    deploy,
    docker,
    mode,
    monorepo,
    oxlint,
    packageManager,
  });

  spinner.message("Creating package.json...");
  await createPackageJSON({
    root,
    appName,
    deploy,
    packageManager,
    oxlint,
    docker,
    mode,
    monorepo,
    plugins,
  });

  spinner.message("Writing project skills...");
  await createSkills({
    root,
    templatePath,
    deploy,
    mode,
    monorepo,
    packageManager,
    plugins,
    skills,
  });

  if (monorepo && packageManager === "pnpm") {
    spinner.message("Creating pnpm-workspace.yaml...");
    const pnpmWorkspaceContent = `packages:\n  - 'apps/*'\n  - 'plugins/*'\n`;
    await writeFile(join(root, "pnpm-workspace.yaml"), pnpmWorkspaceContent);
  }

  if (docker) {
    spinner.message("Copying docker files...");
    const dockerCompose = await readFile(
      join(templatePath, "docker", "docker-compose.yml"),
      "utf-8",
    );
    await writeFile(
      join(root, "docker-compose.yml"),
      dockerCompose.replaceAll(
        "vitnode_postgres_dev",
        `${appName}_vitnode_postgres_dev`,
      ),
    );

    // A Worker is deployed with Wrangler, not as a container.
    if (deploy !== "cloudflare") {
      const pmVersions = await getAvailablePackageManagers();
      await createDockerFiles({
        appName,
        deploy,
        mode,
        monorepo,
        packageManager,
        pmVersion: pmVersions[packageManager],
        root,
      });
    }
  }

  // `src/styles.css` points Tailwind at `@vitnode/core`'s compiled components
  // with a path relative to itself. npm installs into the *root* `node_modules`
  // of a workspace rather than beside each app, so in that one layout the
  // relative path has to climb further. pnpm links the package into the app's
  // own `node_modules`, where the committed path is already correct.
  spinner.message("Updating VitNode paths...");
  if (monorepo && packageManager === "npm" && hasWeb) {
    const stylesPath = join(webDir, "src", "styles.css");
    const stylesContent = await readFile(stylesPath, "utf-8");
    await writeFile(
      stylesPath,
      stylesContent.replaceAll(
        '@source "../node_modules/@vitnode/',
        '@source "../../../node_modules/@vitnode/',
      ),
    );
  }

  if (mode === "apiMonorepo") {
    spinner.message("Setting up environment variables...");
    const envExamplePath = join(webDir, ".env.example");
    if (existsSync(envExamplePath)) {
      await rename(envExamplePath, join(webDir, ".env"));
    }
  }

  let migrationFailure: null | string = null;
  if (install) {
    await installDependencies({
      packageManager,
      cwd: root,
      spinner,
    });

    // Before git, so the schema's first migration is in the initial commit.
    spinner.message("Generating the first database migration...");
    const migration = await generateInitialMigration({
      cwd: hasApi ? apiDir : webDir,
      root,
    });
    if (!migration.ok) migrationFailure = migration.output;
  }

  spinner.message("Preparing README...");
  await createReadme({
    root,
    templatePath,
    deploy,
    docker,
    mode,
    packageManager,
    skills,
  });

  let gitResult: InitGitResult | undefined;
  if (git) {
    spinner.message("Initializing git repository...");
    gitResult = await initGitRepository({ root });
  }

  spinner.stop(
    `${color.green("Success!")} Created ${color.cyan(appName)} at ${color.cyan(root)}`,
  );

  if (migrationFailure !== null) {
    console.log(
      color.yellow(
        "Couldn’t generate the first database migration - the dev script generates it when it first runs.",
      ),
    );
    console.log(
      color.dim(migrationFailure.trim().split("\n").slice(-15).join("\n")),
    );
  }
  if (gitResult && gitResult !== "created") {
    console.log(color.yellow(GIT_WARNINGS[gitResult]));
  }
};
