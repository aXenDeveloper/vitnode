import { spinner as createSpinner, log } from "@clack/prompts";
import { existsSync } from "fs";
import { cp, mkdir, rename, writeFile } from "fs/promises";
import { dirname, join, relative } from "path";
import color from "picocolors";
import { fileURLToPath } from "url";

import type { CreatePluginCliReturn } from "../questions.js";
import type { PluginConfigRegistration } from "./add-plugin-to-config.js";
import type { DevServerTarget } from "./restart-dev-servers.js";

import { getPackageManagerFromRoot } from "../../helpers/get-package-manager-from-root.js";
import { installDependencies } from "../../helpers/install-dependencies.js";
import { isFolderEmpty } from "../../helpers/is-folder-empty.js";
import { runPackageScript } from "../../helpers/run-package-script.js";
import {
  addPluginToConfig,
  needsManualRegistration,
} from "./add-plugin-to-config.js";
import { addPluginToWorkspace } from "./add-plugin-to-workspace.js";
import { createPluginPackageJSON } from "./create-package-json.js";
import { devCommandFor, restartDevServers } from "./restart-dev-servers.js";
import {
  pluginReadmeTemplate,
  pluginRouteScaffold,
} from "./route-templates.js";

const BUILD_SCRIPT = "build:plugins";

const writePluginRouteScaffold = async ({
  pluginName,
  pluginPath,
}: {
  pluginName: string;
  pluginPath: string;
}) => {
  const files = pluginRouteScaffold(pluginName);

  await Promise.all(
    Object.keys(files).map(async file =>
      mkdir(dirname(join(pluginPath, file)), { recursive: true }),
    ),
  );

  await Promise.all(
    Object.entries(files).map(async ([file, contents]) =>
      writeFile(join(pluginPath, file), contents, "utf-8"),
    ),
  );
};

const reportConfigRegistrations = ({
  pluginName,
  registrations,
  rootPath,
}: {
  pluginName: string;
  registrations: PluginConfigRegistration[];
  rootPath: string;
}) => {
  const registered = registrations.filter(
    ({ status }) => status === "registered",
  );

  registered.forEach(({ file }) => {
    console.log(
      `  ${color.green("+")} Registered in ${color.cyan(relative(rootPath, file))}`,
    );
  });

  const unusable = needsManualRegistration(registrations);

  unusable.forEach(({ file, status }) => {
    const reason =
      status === "no-plugins-array"
        ? "has no `plugins` array"
        : "declares no VitNode config call";

    console.log(
      `  ${color.yellow("!")} ${color.cyan(relative(rootPath, file))} ${reason} - add ${color.cyan(pluginName)} to it by hand.`,
    );
  });

  if (registered.length === 0 && unusable.length === 0) {
    console.log(
      `  ${color.yellow("!")} No VitNode config found. Add ${color.cyan(`${pluginName}/config`)} to your app's \`vitnode.config.ts\` and ${color.cyan(`${pluginName}/config.api`)} to its \`vitnode.api.config.ts\`.`,
    );
  }
};

const reportDevServerRestarts = ({
  packageManager,
  pluginName,
  restarted,
  rootPath,
}: {
  packageManager: string;
  pluginName: string;
  restarted: DevServerTarget[];
  rootPath: string;
}) => {
  restarted.forEach(({ dir, kind }) => {
    const what = kind === "vite" ? "dev server and its API" : "API";
    const where = relative(rootPath, dir);

    console.log(
      `  ${color.green("\u21bb")} Restarted the ${what} in ${color.cyan(where === "" ? "." : where)}`,
    );
  });

  console.log(
    `  ${color.yellow("!")} Restart ${color.cyan(devCommandFor(packageManager))} to rebuild ${color.cyan(pluginName)} as you edit it - a plugin's own watcher starts with the dev command.`,
  );
};

export const createPluginVitNode = async ({
  pluginPath,
  pluginName,
  install,
  oxlint,
}: CreatePluginCliReturn & {
  oxlint: boolean;
  pluginName: string;
  pluginPath: string;
}) => {
  const packageManager = getPackageManagerFromRoot(process.cwd());

  const __filename = fileURLToPath(import.meta.url);
  const __dirname = dirname(__filename);
  const templatePath = join(
    __dirname,
    "..",
    "..",
    "..",
    "..",
    "copy-of-vitnode-plugin",
    "root",
  );
  if (!existsSync(templatePath)) {
    log.error(
      `${color.red("Error!")} Template path ${color.cyan(templatePath)} does not exist.`,
    );
    process.exit(1);
  }

  await mkdir(pluginPath, { recursive: true });
  if (!isFolderEmpty(pluginPath, pluginName)) {
    process.exit(1);
  }

  // Started after the checks above: a clack spinner owns its terminal line, so
  // what `isFolderEmpty` prints would land on it, and a spinner still running
  // at `process.exit` reports itself as cancelled.
  const spinner = createSpinner();
  spinner.start(
    `Creating a new VitNode plugin in ${color.green(pluginPath)}. Using ${color.green(packageManager)}...`,
  );

  spinner.message("Preparing the plugin structure...");
  await cp(templatePath, pluginPath, { recursive: true });

  const npmIgnoreTemplatePath = join(pluginPath, "npmignore.template");
  const dotNpmIgnorePath = join(pluginPath, ".npmignore");
  if (existsSync(npmIgnoreTemplatePath)) {
    await rename(npmIgnoreTemplatePath, dotNpmIgnorePath);
  }

  spinner.message("Writing the plugin's first route and API...");
  await writePluginRouteScaffold({ pluginName, pluginPath });
  await writeFile(
    join(pluginPath, "README.md"),
    pluginReadmeTemplate(pluginName),
    "utf-8",
  );

  spinner.message("Creating package.json...");
  await createPluginPackageJSON({
    pluginName,
    pluginPath,
    oxlint,
  });

  if (oxlint) {
    spinner.message("Setting up Oxlint...");
    const templateOxlintPath = join(
      __dirname,
      "..",
      "..",
      "..",
      "..",
      "copy-of-vitnode-app",
      "oxlint-react",
    );

    if (!existsSync(templateOxlintPath)) {
      spinner.error(
        `${color.red("Error!")} Oxlint template path ${color.cyan(
          templateOxlintPath,
        )} does not exist.`,
      );
      process.exit(1);
    }

    await cp(templateOxlintPath, pluginPath, { recursive: true });
  }

  // Find the root of the monorepo (where turbo.json is located)
  let rootPath = process.cwd();
  let currentDir = rootPath;
  while (currentDir !== dirname(currentDir)) {
    if (existsSync(join(currentDir, "turbo.json"))) {
      rootPath = currentDir;
      break;
    }
    currentDir = dirname(currentDir);
  }

  spinner.message("Adding plugin to workspace packages...");
  await addPluginToWorkspace({
    packageManager,
    pluginName,
    pluginPath,
    rootPath,
  });

  spinner.message("Registering the plugin with the apps that can serve it...");
  const registrations = await addPluginToConfig({
    pluginName,
    pluginPath,
    rootPath,
  });

  let built = false;

  if (install) {
    await installDependencies({
      packageManager,
      cwd: pluginPath,
      spinner,
    });

    spinner.message("Building the plugin...");
    const build = await runPackageScript({
      cwd: pluginPath,
      packageManager,
      script: BUILD_SCRIPT,
    });

    built = build.ok;

    if (!build.ok) {
      // Cleared before anything is printed, then started again so the final
      // `stop` below has a spinner to close with the success line.
      spinner.clear();
      log.warn(
        `${color.yellow("Could not build")} ${color.cyan(pluginName)}. Run ${color.cyan(`${packageManager.split("@")[0]} run ${BUILD_SCRIPT}`)} in ${color.cyan(relative(rootPath, pluginPath))} and restart your dev server.`,
      );
      console.log(color.dim(build.output.trimEnd()));
      spinner.start("Finishing up...");
    }
  }

  const restarted = built
    ? await restartDevServers({ registrations, rootPath })
    : [];

  spinner.stop(
    `${color.green("Success!")} Created ${color.cyan(pluginName)} at ${color.cyan(pluginPath)}`,
  );

  reportConfigRegistrations({ pluginName, registrations, rootPath });

  if (built) {
    reportDevServerRestarts({
      packageManager,
      pluginName,
      restarted,
      rootPath,
    });
  }
};
