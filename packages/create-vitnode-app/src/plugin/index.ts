import type { Command } from "commander";

import { basename, resolve } from "node:path";

import { isInteractive } from "../helpers/interactive.js";
import { askText } from "../helpers/prompts.js";
import { validateNpmName } from "../helpers/validate-pkg.js";
import { createPluginVitNode } from "./create/create-plugin-vitnode.js";
import { createPluginQuestionsCli } from "./questions.js";
import {
  reservedPluginNameProblem,
  validationProjectForPlugin,
} from "./validation.js";

const DEFAULT_PLUGIN_NAME = "my-vitnode-plugin";

export const createPlugin = async ({
  program,
  projectPath,
}: {
  program: Command;
  projectPath: string;
}) => {
  let name = projectPath;
  if (!name && !isInteractive(program.opts())) {
    console.error(
      "Name the plugin: create-vitnode-app <name> --plugin, for example create-vitnode-app my-plugin --plugin",
    );
    process.exit(1);
  }
  if (!name) {
    name = await askText({
      message: "What is your plugin named?",
      placeholder: DEFAULT_PLUGIN_NAME,
      defaultValue: DEFAULT_PLUGIN_NAME,
      // An empty answer takes the default, and clack validates before it
      // fills the default in - so the default is what gets checked.
      validate: (name = "") => {
        const base = basename(
          resolve(name === "" ? DEFAULT_PLUGIN_NAME : name),
        );
        const validation = validateNpmName({ name: base });
        if (!validation.valid) {
          return `Invalid plugin name: ${validation.problems[0]}`;
        }

        return reservedPluginNameProblem(base) ?? undefined;
      },
    });
  }

  const { pluginName, pluginPath, oxlint } =
    await validationProjectForPlugin(name);
  // The folder is checked before the questions are asked.
  // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
  const options = await createPluginQuestionsCli(program);
  await createPluginVitNode({
    pluginName,
    pluginPath,
    oxlint,
    ...options,
  });
};
