import type { ResultCollector } from "./json/result";
import type { SignalSource } from "./project/processes";
import type { OutputCapture } from "./ui/capture-output";
import type { Prompter } from "./ui/prompts";
import type { TerminalInput, TerminalStream } from "./ui/terminal";
import type { Ui } from "./ui/ui";

import { createResultCollector } from "./json/result";
import { createPrompter } from "./ui/prompts";
import { detectTerminal } from "./ui/terminal";
import { createUi } from "./ui/ui";

export type Env = Record<string, string | undefined>;

/**
 * Everything the CLI reads from the process it runs in.
 *
 * Commands never touch `process` directly - they get this, so a test can run
 * `vitnode build` against a fake terminal, a fake environment and a fake
 * Ctrl+C without spawning anything.
 */
export interface CliRuntime {
  /**
   * Holds back what anything else in this process prints during a `--json`
   * run: config files, plugins, drivers. Without it, nothing is held back.
   */
  captureOutput?: () => OutputCapture;
  createPrompter?: (ui: Ui) => Prompter;
  cwd: string;
  env: Env;
  platform: NodeJS.Platform;
  signals: SignalSource;
  stderr: TerminalStream;
  stdin: TerminalInput;
  stdout: TerminalStream;
  version: string;
}

export interface OutputOptions {
  /** Print one JSON object instead of text. Only on commands that support it. */
  json?: boolean;
  plain?: boolean;
  verbose?: boolean;
}

/** What a command handler receives. */
export interface CommandContext {
  cwd: string;
  env: Env;
  platform: NodeJS.Platform;
  prompter: Prompter;
  /**
   * The command's typed result, printed by `--json`. Commands always fill it
   * and render the same data through `ui`; `ui` writes nothing under `--json`.
   */
  result: ResultCollector;
  signals: SignalSource;
  ui: Ui;
  version: string;
}

const SILENT: TerminalStream = { isTTY: false, write: () => true };

/** The `ui` of a `--json` run: never interactive, and it prints nothing. */
export const createSilentUi = (verbose = false): Ui =>
  createUi({
    capabilities: {
      ci: true,
      color: false,
      columns: 80,
      interactive: false,
      unicode: false,
    },
    mode: "plain",
    stderr: SILENT,
    stdout: SILENT,
    verbose,
  });

export const createCommandUi = (
  runtime: CliRuntime,
  { plain = false, verbose = false }: OutputOptions,
): Ui =>
  createUi({
    capabilities: detectTerminal({
      env: runtime.env,
      platform: runtime.platform,
      plain,
      stdin: runtime.stdin,
      stdout: runtime.stdout,
    }),
    mode: plain ? "plain" : "pretty",
    stderr: runtime.stderr,
    stdout: runtime.stdout,
    verbose,
  });

export const createCommandContext = (
  runtime: CliRuntime,
  ui: Ui,
  result: ResultCollector = createResultCollector(),
): CommandContext => ({
  cwd: runtime.cwd,
  env: runtime.env,
  platform: runtime.platform,
  prompter: (runtime.createPrompter ?? createPrompter)(ui),
  result,
  signals: runtime.signals,
  ui,
  version: runtime.version,
});
