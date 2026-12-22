import type { Command } from "commander";

import color from "picocolors";

import { askConfirm } from "../helpers/prompts.js";

export interface CreatePluginCliReturn {
  install: boolean;
}

export const createPluginQuestionsCli = async (
  program: Command,
): Promise<CreatePluginCliReturn> => {
  const optionsFromProgram = program.opts();

  const options: CreatePluginCliReturn = {
    install: !optionsFromProgram.skipInstall,
  };

  if (optionsFromProgram.skipInstall === undefined) {
    options.install = await askConfirm({
      message: `Would you like to ${color.blue("install the dependencies")}?`,
    });
  }

  return options;
};
