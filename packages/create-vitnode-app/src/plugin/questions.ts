import type { Command } from "commander";

import color from "picocolors";

import { installOption } from "../helpers/flags.js";
import { isInteractive } from "../helpers/interactive.js";
import { askConfirm } from "../helpers/prompts.js";

export interface CreatePluginCliReturn {
  install: boolean;
}

export const createPluginQuestionsCli = async (
  program: Command,
): Promise<CreatePluginCliReturn> => {
  const optionsFromProgram = program.opts();

  const install = installOption(optionsFromProgram);
  const options: CreatePluginCliReturn = { install: install ?? true };

  if (install === undefined && isInteractive(optionsFromProgram)) {
    options.install = await askConfirm({
      message: `Would you like to ${color.blue("install the dependencies")}?`,
    });
  }

  return options;
};
