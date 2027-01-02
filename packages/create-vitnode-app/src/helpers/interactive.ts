/**
 * Whether the setup may ask questions: a person at a terminal who did not pass
 * `--yes`. Without a terminal on both ends (a pipe, CI, a coding agent) a
 * prompt could never be answered, so every open question takes its default.
 */
export const isInteractive = (
  options: { yes?: boolean },
  {
    stdin = process.stdin,
    stdout = process.stdout,
  }: { stdin?: { isTTY?: boolean }; stdout?: { isTTY?: boolean } } = {},
): boolean =>
  options.yes !== true && stdin.isTTY === true && stdout.isTTY === true;
