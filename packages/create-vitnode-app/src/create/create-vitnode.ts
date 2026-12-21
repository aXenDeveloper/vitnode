import { spinner as createSpinner, log } from "@clack/prompts";
import { existsSync } from "node:fs";
import {
  copyFile,
  cp,
  mkdir,
  readFile,
  rename,
  writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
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
import { addOfficialPlugins } from "./official-plugins.js";
import { gateDevOnDatabase } from "./turbo-config.js";

const GIT_WARNINGS: Record<Exclude<InitGitResult, "created">, string> = {
  "already-in-repository":
    "Skipped git setup - the project already lives inside a git repository.",
  failed:
    'Could not initialize a git repository. Run "git init" in the project yourself once git is configured.',
  "git-unavailable":
    'Git is not installed, so no repository was created. Run "git init" in the project after installing git.',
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
  monorepo,
  plugins,
}: CreateCliReturn & {
  appName: string;
  root: string;
}) => {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = dirname(__filename);
  const templatePath = join(__dirname, "..", "..", "..", "copy-of-vitnode-app");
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

  const monorepoStructure = {
    api: join(root, "apps", "api"),
    web: join(root, "apps", "web"),
  };

  spinner.message("Preparing the project structure...");
  if (monorepo || mode === "apiMonorepo") {
    monorepo = true;
    const dirsToCreate: string[] = [];
    if (mode === "apiMonorepo" || (monorepo && mode === "onlyApi")) {
      dirsToCreate.push(monorepoStructure.api);
    }
    if (mode === "apiMonorepo" || (monorepo && mode === "singleApp")) {
      dirsToCreate.push(monorepoStructure.web);
    }
    await Promise.all(
      dirsToCreate.map(async dir => mkdir(dir, { recursive: true })),
    );
  }

  spinner.message("Copying files...");
  await cp(join(templatePath, ".vscode"), join(root, ".vscode"), {
    recursive: true,
  });
  if (mode === "singleApp") {
    const destination = monorepo ? monorepoStructure.web : root;

    /**
     * `root` first, then `api-single-app` over the top - sequentially, because
     * they land in the *same* directory and the order is what decides the
     * bytes.
     *
     * It was one `Promise.all`, which is a race whenever the two trees share a
     * path. They shared two: `.gitignore_template` and `.env.example`. The
     * overlay's copies were stale - missing `.output`, `.nitro` and the
     * generated `src/*.gen.ts`, and dropping `VITNODE_API_URL` and
     * `CRON_SECRET` from the environment - so which of the two a new project got
     * depended on which `cp` finished last. Both are deleted; `root` owns every
     * generic host file and `api-single-app` is a true overlay of API-specific
     * additions.
     *
     * The order stays explicit anyway. There is nothing overlapping left to
     * decide, but "the overlay is applied over the base" is the contract, and it
     * is the one an author adding a file to either tree needs to be able to
     * rely on.
     */
    await cp(join(templatePath, "root"), destination, { recursive: true });
    await cp(join(templatePath, "api-single-app"), destination, {
      recursive: true,
    });

    // Cloudflare Workers: the Worker preset, the realtime hub's Wrangler
    // config and a per-request database client, over the same app.
    if (deploy === "cloudflare") {
      await cp(join(templatePath, "cloudflare"), destination, {
        recursive: true,
      });
      const wranglerPath = join(destination, "wrangler.jsonc");
      await writeFile(
        wranglerPath,
        (await readFile(wranglerPath, "utf-8")).replace(
          "{{WORKER_NAME}}",
          workerNameOf(appName),
        ),
      );
      const gitignorePath = join(destination, ".gitignore_template");
      await writeFile(
        gitignorePath,
        (await readFile(gitignorePath, "utf-8")) + CLOUDFLARE_GITIGNORE,
      );
    }
  } else if (mode === "apiMonorepo") {
    // Two different destinations, so these genuinely are independent.
    await Promise.all([
      cp(join(templatePath, "root"), monorepoStructure.web, {
        recursive: true,
      }),
      cp(join(templatePath, "api"), monorepoStructure.api, {
        recursive: true,
      }),
    ]);

    if (deploy === "bun") {
      await cp(join(templatePath, "api-bun"), monorepoStructure.api, {
        recursive: true,
      });
    }
  } else if (mode === "onlyApi") {
    await cp(
      join(templatePath, "api"),
      monorepo ? monorepoStructure.api : root,
      {
        recursive: true,
      },
    );

    if (deploy === "bun") {
      await cp(
        join(templatePath, "api-bun"),
        monorepo ? monorepoStructure.api : root,
        {
          recursive: true,
        },
      );
    }
  }

  if (mode === "apiMonorepo" || (monorepo && mode !== "singleApp")) {
    await cp(join(templatePath, "monorepo"), root, {
      recursive: true,
    });
  } else if (monorepo && mode === "singleApp") {
    // Copy only the necessary monorepo files, excluding the api folder
    await copyFile(
      join(templatePath, "monorepo", "turbo.json"),
      join(root, "turbo.json"),
    );
    await copyFile(
      join(templatePath, "monorepo", ".gitignore_template"),
      join(root, ".gitignore_template"),
    );
  }
  if (monorepo) {
    // The package names `createPackageJSON` gives the two apps.
    await gateDevOnDatabase({
      databaseOwner: mode === "singleApp" ? "web" : "api",
      root,
    });
  }

  if (deploy === "bun" && mode !== "onlyApi") {
    const viteConfigPath = join(
      monorepo || mode === "apiMonorepo" ? monorepoStructure.web : root,
      "vite.config.ts",
    );
    const viteConfig = await readFile(viteConfigPath, "utf-8");
    const withBunPreset = viteConfig.replace(
      NITRO_PLUGIN_LINE,
      BUN_NITRO_PLUGIN,
    );
    if (withBunPreset === viteConfig) {
      throw new Error(
        `Could not set Nitro's bun preset in ${viteConfigPath}: the template's nitro() call changed.`,
      );
    }
    await writeFile(viteConfigPath, withBunPreset);
  }

  if (oxlint) {
    spinner.message("Copying Oxlint & Oxfmt files...");
    if (monorepo) {
      if (existsSync(monorepoStructure.api)) {
        await cp(join(templatePath, "oxlint"), monorepoStructure.api, {
          recursive: true,
        });
      }
      if (existsSync(monorepoStructure.web)) {
        await cp(join(templatePath, "oxlint-react"), monorepoStructure.web, {
          recursive: true,
        });
      }
    } else {
      if (mode === "onlyApi") {
        await cp(join(templatePath, "oxlint"), root, {
          recursive: true,
        });
      } else if (mode === "singleApp") {
        await cp(join(templatePath, "oxlint-react"), root, {
          recursive: true,
        });
      }
    }
  }

  spinner.message("Renaming special files...");
  await rename(join(root, ".gitignore_template"), join(root, ".gitignore"));
  if (mode === "apiMonorepo" || monorepo) {
    if (existsSync(join(monorepoStructure.api, ".gitignore_template"))) {
      await rename(
        join(monorepoStructure.api, ".gitignore_template"),
        join(monorepoStructure.api, ".gitignore"),
      );
    }
    if (existsSync(join(monorepoStructure.web, ".gitignore_template"))) {
      await rename(
        join(monorepoStructure.web, ".gitignore_template"),
        join(monorepoStructure.web, ".gitignore"),
      );
    }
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

  if ((mode === "apiMonorepo" || monorepo) && packageManager === "pnpm") {
    spinner.message("Creating pnpm-workspace.yaml...");
    const pnpmWorkspaceContent = `packages:\n  - 'apps/*'\n  - 'plugins/*'\n`;
    await writeFile(join(root, "pnpm-workspace.yaml"), pnpmWorkspaceContent);
  }

  if (docker) {
    spinner.message("Copying docker files...");
    await copyFile(
      join(templatePath, "docker", "docker-compose.yml"),
      join(root, "docker-compose.yml"),
    );

    const dockerComposePath = join(root, "docker-compose.yml");
    const dockerComposeContent = await readFile(dockerComposePath, "utf-8");
    const updatedContent = dockerComposeContent.replace(
      /vitnode_postgres_dev/g,
      `${appName}_vitnode_postgres_dev`,
    );
    await writeFile(dockerComposePath, updatedContent);

    // A Worker is deployed with Wrangler, not as a container.
    if (deploy !== "cloudflare") {
      const pmVersions = await getAvailablePackageManagers();
      await createDockerFiles({
        appName,
        deploy,
        mode,
        monorepo: !!monorepo,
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
  if (
    (mode === "apiMonorepo" || monorepo) &&
    packageManager === "npm" &&
    mode !== "onlyApi"
  ) {
    const stylesPath = join(monorepoStructure.web, "src", "styles.css");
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
    const envExamplePath = join(monorepoStructure.web, ".env.example");
    if (existsSync(envExamplePath)) {
      await rename(envExamplePath, join(monorepoStructure.web, ".env"));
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
      cwd:
        mode === "apiMonorepo" || (monorepo && mode === "onlyApi")
          ? monorepoStructure.api
          : monorepo
            ? monorepoStructure.web
            : root,
      root,
    });
    if (!migration.ok) migrationFailure = migration.output;

    spinner.message("Preparing README...");
    await copyFile(join(templatePath, "README.md"), join(root, "README.md"));
    let readmeContent = await readFile(join(root, "README.md"), "utf-8");
    readmeContent = readmeContent.replaceAll("pnpm", packageManager);

    let startUrlsText = "[http://localhost:3000](http://localhost:3000)";
    if (mode === "onlyApi") {
      startUrlsText = "[http://localhost:8000](http://localhost:8000)";
    } else if (mode === "apiMonorepo") {
      startUrlsText =
        "[http://localhost:3000](http://localhost:3000) for the Web app and [http://localhost:8000](http://localhost:8000) for the API";
    }

    readmeContent = readmeContent.replace("{{START_URLS}}", startUrlsText);
    if (deploy === "cloudflare") {
      const run = packageManager === "npm" ? "npm run" : packageManager;
      readmeContent += `
## Deploy to Cloudflare Workers

\`${run} dev\` runs the app on Node for development. To run the real Worker,
with WebSockets served by the \`VitNodeRealtimeHub\` Durable Object, copy
\`.dev.vars.example\` to \`.dev.vars\`, then:

\`\`\`bash
${run} build
${run} preview
\`\`\`

To deploy, set each secret once with
\`npx wrangler secret put POSTGRES_URL\`,
then run \`${run} check:cloudflare\` (a dry run) and
\`${run} deploy:cloudflare\`. See
[Cloudflare Workers](https://vitnode.com/docs/dev/deployments/cloud/cloudflare) in the docs.
`;
    }
    if (docker && deploy !== "cloudflare") {
      readmeContent += `
## Deploy with Docker

\`Dockerfile\` builds the production image and \`docker-compose.prod.yml\` runs
it with PostgreSQL, Redis and a one-off migration job. Put
\`POSTGRES_PASSWORD\`, \`REDIS_PASSWORD\`, \`VITNODE_WEB_URL\` and \`CRON_SECRET\`${
        mode === "apiMonorepo" ? " (and `VITNODE_API_URL`)" : ""
      }
in \`.env.production\`, then:

\`\`\`bash
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
\`\`\`

See [Docker](https://vitnode.com/docs/dev/deployments/docker) in the docs.
`;
    }
    await writeFile(join(root, "README.md"), readmeContent);
  }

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
        "Could not generate the first database migration - the dev script generates it when it first runs.",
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
