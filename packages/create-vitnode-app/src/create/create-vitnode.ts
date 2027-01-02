import { log } from "@clack/prompts";
import { existsSync, readdirSync } from "node:fs";
import {
  copyFile,
  cp,
  mkdir,
  readFile,
  rename,
  writeFile,
} from "node:fs/promises";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import color from "picocolors";

import type { InitGitResult } from "../helpers/init-git.js";
import type { CreateCliReturn } from "../questions.js";

import {
  hasFeatures,
  isFeatureFile,
  prepareFeatures,
  withoutFeatures,
} from "../helpers/app-features.js";
import { fillSite } from "../helpers/fill-site.js";
import {
  generateInitialMigration,
  generateRegistries,
} from "../helpers/generate-initial-migration.js";
import { generateRouteTree } from "../helpers/generate-route-tree.js";
import { getAvailablePackageManagers } from "../helpers/get-available-package-managers.js";
import { initGitRepository } from "../helpers/init-git.js";
import { installDependencies } from "../helpers/install-dependencies.js";
import { isFolderEmpty } from "../helpers/is-folder-empty.js";
import { createProgress } from "../helpers/progress.js";
import { canCheck, checkSite } from "../helpers/run-check.js";
import { expectedIn } from "../validation.js";
import {
  appUrl,
  createAgentsFiles,
  envFileOf,
  startCommand,
} from "./agents-md.js";
import { createDockerFiles } from "./create-docker.js";
import { createEnvFiles, databaseUrlOf } from "./create-env.js";
import { createPackageJSON } from "./create-package-json.js";
import { createReadme } from "./create-readme.js";
import { nextSteps } from "./next-steps.js";
import { addOfficialPlugins } from "./official-plugins.js";
import { commandsFor } from "./package-manager-commands.js";
import {
  defaultDescription,
  personalizeSite,
  titleOf,
} from "./personalize-site.js";
import { createStartScript } from "./start-script.js";
import { gateDevOnDatabase } from "./turbo-config.js";
import { createSkills } from "./write-skills.js";

const GIT_WARNINGS: Record<Exclude<InitGitResult, "created">, string> = {
  uncommitted:
    "Created a git repository without a first commit. Set git’s user.name and user.email, then commit.",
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

/** Paths of the files already in `root`, without git's own. */
const listExistingFiles = (root: string): string[] =>
  readdirSync(root, { withFileTypes: true })
    .filter(({ name }) => !name.startsWith(".git"))
    .flatMap(entry =>
      entry.isDirectory()
        ? readdirSync(join(root, entry.name), {
            recursive: true,
            withFileTypes: true,
          })
            .filter(child => !child.isDirectory())
            .map(child => relative(root, join(child.parentPath, child.name)))
        : [entry.name],
    );

export const createVitNode = async ({
  root,
  appName,
  check,
  color: brandColor,
  databaseUrl,
  deploy,
  title = titleOf(appName),
  description = defaultDescription(title),
  font,
  packageManager,
  port,
  oxlint,
  git,
  install,
  docker,
  mode,
  monorepo: wantsMonorepo,
  plugins,
  setup,
  skills,
  theme,
  timeZone,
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
  if (!isFolderEmpty(root, appName, expectedIn(root, setup))) {
    process.exit(1);
  }

  // Files that were there before: never part of the first commit.
  const existingFiles = listExistingFiles(root).filter(
    file => !isFeatureFile(file),
  );
  const isFeatured = hasFeatures(root);

  // Started after the checks above: a clack spinner owns its terminal line, so
  // what `isFolderEmpty` prints would land on it.
  const plain = !process.stdout.isTTY;
  const progress = createProgress(!plain);
  progress.phase(
    `Creating a new VitNode app in ${color.green(root)}. Using ${color.green(packageManager)}...`,
  );

  const monorepo = !!wantsMonorepo || mode === "apiMonorepo";
  const hasApi = mode !== "singleApp";
  const hasWeb = mode !== "onlyApi";
  const apiDir = monorepo ? join(root, "apps", "api") : root;
  const webDir = monorepo ? join(root, "apps", "web") : root;

  progress.step("Copying files...");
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
    progress.step("Copying Oxlint & Oxfmt files...");
    if (hasApi) {
      await cp(join(templatePath, "oxlint"), apiDir, { recursive: true });
    }
    if (hasWeb) {
      await cp(join(templatePath, "oxlint-react"), webDir, {
        recursive: true,
      });
    }
  }

  progress.step("Renaming special files...");
  for (const dir of new Set([apiDir, root, webDir])) {
    const template = join(dir, ".gitignore_template");
    if (existsSync(template)) await rename(template, join(dir, ".gitignore"));
  }

  if (plugins.length > 0) {
    progress.step("Registering plugins...");
    await addOfficialPlugins({ mode, monorepo, plugins, root });
  }

  await personalizeSite({
    appDirs: [webDir, apiDir],
    color: brandColor,
    description,
    font,
    plugins,
    theme,
    timeZone,
    title,
  });
  await createEnvFiles({ databaseUrl, docker, mode, monorepo, port, root });
  await createStartScript({ deploy, mode, monorepo, packageManager, root });

  progress.step("Writing AGENTS.md for AI coding agents...");
  await createAgentsFiles({
    root,
    templatePath,
    deploy,
    docker,
    mode,
    monorepo,
    oxlint,
    packageManager,
    plugins,
    port,
    skills,
  });

  progress.step("Creating package.json...");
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

  progress.step("Writing project skills...");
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
    progress.step("Creating pnpm-workspace.yaml...");
    const pnpmWorkspaceContent = `packages:\n  - 'apps/*'\n  - 'plugins/*'\n`;
    await writeFile(join(root, "pnpm-workspace.yaml"), pnpmWorkspaceContent);
  }

  if (docker) {
    progress.step("Copying docker files...");
    // No `container_name` in there: Compose names the containers after the `-p`
    // project of `docker:dev`, so two apps on one machine never clash.
    await copyFile(
      join(templatePath, "docker", "docker-compose.yml"),
      join(root, "docker-compose.yml"),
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

  /** Resolves with why the first migration could not be written, if so. */
  const installApp = async () => {
    await installDependencies({
      packageManager,
      cwd: root,
      progress,
    });

    // Before git, so the schema's first migration is in the initial commit.
    progress.phase("Generating the first database migration...");
    const migration = await generateInitialMigration({
      cwd: hasApi ? apiDir : webDir,
      root,
    });

    // Both are generated again by `dev` and `build`. Here they let the editor
    // and `tsc` read the project right away.
    if (hasWeb) {
      progress.step("Generating the route types...");
      // The migration already wrote the registries of an app with its own API.
      if (hasApi) await generateRegistries(webDir);
      await generateRouteTree(webDir);
    }

    return migration.ok ? null : migration.output;
  };
  const installAndFill = async () => {
    const migrationFailure = install ? await installApp() : null;
    if (setup === undefined) return { migrationFailure };
    progress.phase("Filling the site...");

    return {
      filled: await fillSite({
        cwd: hasApi ? apiDir : webDir,
        file: setup,
        root,
      }),
      migrationFailure,
    };
  };
  // Without a file to fill it from there are no members to wait for.
  const { filled, migrationFailure } = await (isFeatured && setup !== undefined
    ? withoutFeatures(root, installAndFill)
    : installAndFill());

  progress.step("Preparing README...");
  await createReadme({
    root,
    templatePath,
    deploy,
    description,
    docker,
    mode,
    packageManager,
    skills,
    title,
  });

  let gitResult: InitGitResult | undefined;
  if (git) {
    progress.step("Initializing git repository...");
    gitResult = await initGitRepository({
      exclude: existingFiles,
      root,
    });
  }

  const canRunCheck = canCheck({
    check,
    databaseUrl: databaseUrlOf({ databaseUrl }),
    deploy,
    install,
    isFilled: filled?.ok === true,
    isInteractive: !plain,
    mode,
  });
  // The check does it too, and says so.
  const prepared =
    isFeatured && filled?.ok === true && !canRunCheck
      ? await prepareFeatures(root)
      : undefined;
  if (canRunCheck) progress.phase("Checking the site...");
  const checked = canRunCheck
    ? await checkSite({ cwd: webDir, port, root })
    : undefined;

  progress.stop(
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
  if (filled) {
    console.log(
      filled.ok
        ? filled.output.trim()
        : `${color.yellow("The app is ready, but the site could not be filled:")}\n${filled.output.trim()}\nFix it and run: ${commandsFor(packageManager).vitnode} setup`,
    );
  }
  if (prepared?.ok === false) {
    console.log(
      `${color.yellow("The tables of the features could not be created:")}\n${prepared.output.trim()}`,
    );
  }
  if (checked) console.log(`\n${checked.output.trim()}`);
  if (!plain) return;

  const options = {
    deploy,
    docker,
    mode,
    monorepo,
    oxlint,
    packageManager,
    plugins,
    port,
    skills,
  };
  console.log(
    nextSteps({
      checked: checked && { ok: checked.ok, picture: checked.picture },
      databaseUrl: databaseUrlOf({ databaseUrl }),
      docker,
      envFile: envFileOf(options),
      dockerCommand: `${commandsFor(packageManager).run} docker:dev`,
      folder: relative(process.cwd(), root),
      install: install ? undefined : `${packageManager} install`,
      plugins: mode === "onlyApi" ? null : plugins,
      start: startCommand(options),
      url: appUrl(options),
      vitnode: commandsFor(packageManager).vitnode,
    }),
  );
};
