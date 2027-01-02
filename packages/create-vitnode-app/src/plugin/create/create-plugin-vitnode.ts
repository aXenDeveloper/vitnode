import { log } from "@clack/prompts";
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
import { createProgress } from "../../helpers/progress.js";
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
      status === "failed"
        ? "couldn’t be updated"
        : status === "no-plugins-array"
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
  // `validationProjectForPlugin` made sure this is the workspace root.
  const rootPath = process.cwd();
  const packageManager = getPackageManagerFromRoot(rootPath);
  const packageRoot = fileURLToPath(new URL("../../../..", import.meta.url));
  const templatePath = join(packageRoot, "copy-of-vitnode-plugin", "root");
  if (!existsSync(templatePath)) {
    log.error(
      `${color.red("Error!")} Template path ${color.cyan(templatePath)} doesn’t exist.`,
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
  const progress = createProgress(process.stdout.isTTY);
  progress.phase(
    `Creating a new VitNode plugin in ${color.green(pluginPath)}. Using ${color.green(packageManager)}...`,
  );

  progress.step("Preparing the plugin structure...");
  await cp(templatePath, pluginPath, { recursive: true });

  const npmIgnoreTemplatePath = join(pluginPath, "npmignore.template");
  if (existsSync(npmIgnoreTemplatePath)) {
    await rename(npmIgnoreTemplatePath, join(pluginPath, ".npmignore"));
  }

  progress.step("Writing the plugin's first route and API...");
  await writePluginRouteScaffold({ pluginName, pluginPath });
  await writeFile(
    join(pluginPath, "README.md"),
    pluginReadmeTemplate(pluginName),
    "utf-8",
  );

  progress.step("Creating package.json...");
  await createPluginPackageJSON({
    pluginName,
    pluginPath,
    oxlint,
  });

  if (oxlint) {
    progress.step("Setting up Oxlint...");
    const templateOxlintPath = join(
      packageRoot,
      "copy-of-vitnode-app",
      "oxlint-react",
    );
    if (!existsSync(templateOxlintPath)) {
      progress.pause();
      console.error(
        `${color.red("Error!")} Oxlint template path ${color.cyan(
          templateOxlintPath,
        )} doesn’t exist.`,
      );
      process.exit(1);
    }

    await cp(templateOxlintPath, pluginPath, { recursive: true });
  }

  progress.step("Adding plugin to workspace packages...");
  const failedPackages = await addPluginToWorkspace({
    packageManager,
    pluginName,
    pluginPath,
    rootPath,
  });

  progress.step("Registering the plugin with the apps that can serve it...");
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
      progress,
    });

    progress.phase("Building the plugin...");
    const build = await runPackageScript({
      cwd: pluginPath,
      packageManager,
      script: BUILD_SCRIPT,
    });

    built = build.ok;

    if (!build.ok) {
      progress.interrupt(() => {
        log.warn(
          `${color.yellow("Couldn’t build")} ${color.cyan(pluginName)}. Run ${color.cyan(`${packageManager.split("@")[0]} run ${BUILD_SCRIPT}`)} in ${color.cyan(relative(rootPath, pluginPath))} and restart your dev server.`,
        );
        console.log(color.dim(build.output.trimEnd()));
      });
    }
  }

  const restarted = built
    ? await restartDevServers({ registrations, rootPath })
    : [];

  progress.stop(
    `${color.green("Success!")} Created ${color.cyan(pluginName)} at ${color.cyan(pluginPath)}`,
  );

  failedPackages.forEach(file => {
    console.log(
      `  ${color.yellow("!")} ${color.cyan(relative(rootPath, file))} couldn’t be updated. If that app uses the plugin, add ${color.cyan(pluginName)} to its dependencies by hand.`,
    );
  });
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
