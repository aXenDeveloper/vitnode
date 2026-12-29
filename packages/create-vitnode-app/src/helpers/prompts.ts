import type {
  CANCEL_SYMBOL,
  ConfirmOptions,
  MultiSelectOptions,
  SelectOptions,
  TextOptions,
} from "@clack/prompts";

import {
  cancel,
  confirm,
  isCancel,
  multiselect,
  select,
  text,
} from "@clack/prompts";

/**
 * Runs one clack prompt and returns its answer.
 *
 * A prompt the user cancels (Ctrl+C or Esc) resolves with a cancel symbol
 * instead of throwing, so every prompt goes through here: walking away from
 * the setup says goodbye and exits with `0`, it is not an error.
 *
 * So does a prompt whose input ends - stdin closed, or piped answers that ran
 * out. clack would wait for a key that can no longer come and Node would exit
 * on the unsettled promise, so abort and report incomplete input to the calling script.
 */
const ask = async <T>(
  prompt: (signal: AbortSignal) => Promise<T | typeof CANCEL_SYMBOL>,
): Promise<T> => {
  const input = new AbortController();
  const onEnd = () => {
    input.abort();
  };

  if (process.stdin.readableEnded) {
    input.abort();
  } else {
    process.stdin.once("end", onEnd);
  }

  const answer = await prompt(input.signal);
  process.stdin.off("end", onEnd);

  if (input.signal.aborted) {
    cancel(
      "Input ended before setup was complete. Run setup again and answer all prompts.",
    );
    process.exit(1);
  }

  if (isCancel(answer)) {
    cancel("👋 VitNode setup cancelled - see you next time!");
    process.exit(0);
  }

  return answer;
};

export const askText = async (options: TextOptions): Promise<string> =>
  await ask(async signal => await text({ ...options, signal }));

export const askConfirm = async (options: ConfirmOptions): Promise<boolean> =>
  await ask(async signal => await confirm({ ...options, signal }));

export const askSelect = async <Value>(
  options: SelectOptions<Value>,
): Promise<Value> =>
  await ask(async signal => await select({ ...options, signal }));

export const askMultiselect = async <Value>(
  options: MultiSelectOptions<Value>,
): Promise<Value[]> =>
  await ask(async signal => await multiselect({ ...options, signal }));
