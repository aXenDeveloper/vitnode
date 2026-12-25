import type * as Clack from "@clack/prompts";

import type { Ui } from "./ui";

import { CliError, EXIT_CODE, UserError } from "../errors";

export interface PromptChoice<T extends string> {
  checked?: boolean;
  name: string;
  value: T;
}

export interface Prompter {
  confirm: (
    message: string,
    options?: { default?: boolean },
  ) => Promise<boolean>;
  /** Pick any number; `required` refuses an empty answer. */
  multiSelect: <T extends string>(
    message: string,
    choices: readonly PromptChoice<T>[],
  ) => Promise<T[]>;
  /** Pick exactly one. */
  select: <T extends string>(
    message: string,
    choices: readonly PromptChoice<T>[],
    options?: { default?: T },
  ) => Promise<T>;
  text: (
    message: string,
    options?: {
      default?: string;
      validate?: (value: string) => string | true;
    },
  ) => Promise<string>;
}

const toOptions = (choices: readonly PromptChoice<string>[]) =>
  choices.map(({ name, value }) => ({ label: name, value }));

const cancelled = () =>
  new CliError("usage", "Cancelled.", {
    code: "usage.cancelled",
    exitCode: EXIT_CODE.interrupted,
  });

/**
 * Prompts in the CLI's own visual language: `◆` while asking, `◇` once
 * answered, so a finished prompt reads like the rest of the output.
 *
 * `@clack/prompts` is imported on first use - `vitnode --help` and every
 * command that never asks anything should not pay for it.
 */
export const createPrompter = (ui: Ui): Prompter => {
  const ask = async <T>(
    prompt: (clack: typeof Clack) => Promise<T | typeof Clack.CANCEL_SYMBOL>,
  ): Promise<T> => {
    if (!ui.interactive) {
      throw new UserError(
        "This command needs an answer, but the terminal is not interactive.",
        { code: "usage.answer_required" },
      );
    }

    const clack = await import("@clack/prompts");
    const answer = await prompt(clack);
    // Ctrl+C and Esc resolve with a cancel symbol instead of throwing.
    if (clack.isCancel(answer)) throw cancelled();

    return answer;
  };

  return {
    confirm: async (message, options = {}) =>
      ask(async clack =>
        clack.confirm({ initialValue: options.default, message }),
      ),
    multiSelect: async <T extends string>(
      message: string,
      choices: readonly PromptChoice<T>[],
    ) =>
      ask<T[]>(
        async clack =>
          clack.multiselect<string>({
            initialValues: choices
              .filter(choice => choice.checked)
              .map(choice => choice.value),
            message,
            options: toOptions(choices),
            required: true,
          }) as Promise<T[] | typeof Clack.CANCEL_SYMBOL>,
      ),
    select: async <T extends string>(
      message: string,
      choices: readonly PromptChoice<T>[],
      options: { default?: T } = {},
    ) =>
      ask<T>(
        async clack =>
          clack.select<string>({
            initialValue: options.default,
            message,
            options: toOptions(choices),
          }) as Promise<T | typeof Clack.CANCEL_SYMBOL>,
      ),
    text: async (message, options = {}) => {
      const { default: fallback = "", validate } = options;

      return ask(async clack =>
        clack.text({
          defaultValue: fallback,
          message,
          placeholder: fallback,
          // Runs on what was typed, so an empty answer is checked as the default.
          validate: value => {
            const answer =
              value === undefined || value === "" ? fallback : value;
            const result = validate?.(answer) ?? true;

            return result === true ? undefined : result;
          },
        }),
      );
    },
  };
};

/**
 * Asks before something irreversible - or, where nobody can be asked, refuses
 * unless the command line already said yes.
 *
 * Never waits on a non-interactive terminal: a CI job either passed the flag
 * or gets a usage error naming it.
 */
export const requireConfirmation = async ({
  flag = "--yes",
  message,
  prompter,
  ui,
  yes,
}: {
  flag?: string;
  message: string;
  prompter: Prompter;
  ui: Ui;
  yes: boolean;
}): Promise<boolean> => {
  if (yes) return true;

  if (!ui.interactive) {
    throw new UserError(
      `${message} Confirmation is required, but the terminal is not interactive.`,
      {
        code: "usage.confirmation_required",
        hint: `Pass ${flag} to confirm from a script or CI job.`,
      },
    );
  }

  return prompter.confirm(message, { default: true });
};
