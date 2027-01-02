import { CommanderError } from "commander";

import type { CliRuntime, OutputOptions } from "./context";
import type { Ui } from "./ui/ui";

import { CLI_COMMANDS, commandIdOf, optionArguments } from "./capabilities";
import {
  createCommandContext,
  createCommandUi,
  createSilentUi,
} from "./context";
import { EXIT_CODE, UserError } from "./errors";
import { renderRootHelp } from "./help";
import { createResultCollector, serializeEnvelope } from "./json/result";
import { createSanitizer } from "./json/sanitize";
import { createProgram } from "./program";
import { projectRoots } from "./project/roots";
import { exitCodeOf, issueOfError, reportError } from "./report-error";

export type { CliRuntime } from "./context";

/** Commander's own exits that are not failures: help and version. */
const QUIET_EXITS = new Set([
  "commander.help",
  "commander.helpDisplayed",
  "commander.version",
]);

const COMMANDER_CODES: Record<string, string> = {
  "commander.excessArguments": "usage.unexpected_argument",
  "commander.missingArgument": "usage.missing_argument",
  "commander.unknownCommand": "usage.unknown_command",
  "commander.unknownOption": "usage.unknown_option",
};

const fromCommanderError = (error: CommanderError): UserError =>
  new UserError(error.message.replace(/^error:\s*/i, ""), {
    code: COMMANDER_CODES[error.code],
    hint: "Run vitnode --help to see every command, or vitnode <command> --help for its options.",
  });

const HELP_FLAGS = new Set(["--help", "--version", "-h", "-v"]);

/**
 * Whether this run answers in JSON. Read from the raw arguments, so a line
 * that does not parse is answered in the format it asked for. `--help` and
 * `--version` print text whatever else is on the line.
 */
const wantsJson = (argv: readonly string[]): boolean => {
  const flags = optionArguments(argv);

  return (
    flags.some(flag => flag === "--json" || flag.startsWith("--json=")) &&
    !flags.some(flag => HELP_FLAGS.has(flag))
  );
};

/**
 * Runs one invocation and resolves with the exit code.
 *
 * Never calls `process.exit` and never throws - the entry point decides what
 * to do with the number, which is what lets the whole CLI run inside a test.
 */
export const runCli = async (
  argv: readonly string[],
  runtime: CliRuntime,
): Promise<number> =>
  wantsJson(argv) ? runJson(argv, runtime) : runText(argv, runtime);

const runText = async (
  argv: readonly string[],
  runtime: CliRuntime,
): Promise<number> => {
  // Read before parsing, so even a usage error is reported the way the
  // developer asked: plain in CI, with a stack trace under --verbose.
  const requested: OutputOptions = {
    plain: argv.includes("--plain"),
    verbose: argv.includes("--verbose") || runtime.env.VITNODE_DEBUG === "1",
  };
  let ui: Ui = createCommandUi(runtime, requested);
  let exitCode: number = EXIT_CODE.ok;

  if (argv.length === 0) {
    ui.line(renderRootHelp(ui).trimEnd());

    return EXIT_CODE.ok;
  }

  const program = createProgram({
    argv,
    context: options => {
      ui = createCommandUi(runtime, {
        plain: options.plain ?? requested.plain,
        verbose: options.verbose ?? requested.verbose,
      });

      return createCommandContext(runtime, ui);
    },
    setExitCode: code => {
      exitCode = code;
    },
    ui,
    version: runtime.version,
  });

  try {
    await program.parseAsync([...argv], { from: "user" });

    return exitCode;
  } catch (error) {
    if (error instanceof CommanderError) {
      if (QUIET_EXITS.has(error.code)) return error.exitCode;

      return reportError(ui, fromCommanderError(error));
    }

    return reportError(ui, error);
  }
};

/** What went wrong with a `--json` line that never reached its command. */
const jsonUsageError = (
  argv: readonly string[],
  error: CommanderError,
): UserError => {
  const command = commandIdOf(argv);
  if (QUIET_EXITS.has(error.code)) {
    return new UserError("No command was given to run with --json.", {
      code: "usage.missing_command",
      hint: "Run vitnode --help to see every command.",
    });
  }
  if (
    error.code === "commander.unknownOption" &&
    error.message.includes("'--json") &&
    command !== null &&
    !CLI_COMMANDS[command].json
  ) {
    return new UserError(
      `vitnode ${command.replace(".", " ")} does not support --json.`,
      {
        code: "usage.json_unsupported",
        hint: "Run it without --json, and use --plain for line-based output.",
      },
    );
  }

  return fromCommanderError(error);
};

/**
 * One run with `--json`: exactly one JSON object and a newline on stdout,
 * whatever happens. `--verbose` adds sanitized diagnostics on stderr; `--plain`
 * changes nothing here.
 */
const runJson = async (
  argv: readonly string[],
  runtime: CliRuntime,
): Promise<number> => {
  const verbose =
    argv.includes("--verbose") || runtime.env.VITNODE_DEBUG === "1";
  const capture = runtime.captureOutput?.();
  const result = createResultCollector();
  const ui = createSilentUi(verbose);
  const diagnostics: string[] = [];
  let exitCode: number = EXIT_CODE.ok;

  const program = createProgram({
    argv,
    context: () => createCommandContext(runtime, ui, result),
    setExitCode: code => {
      exitCode = code;
    },
    ui,
    version: runtime.version,
  });

  try {
    await program.parseAsync([...argv], { from: "user" });
  } catch (thrown) {
    const error =
      thrown instanceof CommanderError ? jsonUsageError(argv, thrown) : thrown;
    const { diagnostic, issue } = issueOfError(error);
    result.error(issue);
    if (diagnostic !== undefined) diagnostics.push(diagnostic);
    exitCode = exitCodeOf(error);
  }

  const held = capture?.restore() ?? "";
  if (held.trim() !== "") diagnostics.unshift(held.trimEnd());

  const sanitizer = createSanitizer({
    env: runtime.env,
    home: runtime.env.HOME,
    roots: projectRoots(runtime.cwd),
  });
  if (verbose && diagnostics.length > 0) {
    runtime.stderr.write(`${sanitizer.text(diagnostics.join("\n"))}\n`);
  }

  const { data, errors, warnings } = result.snapshot();
  runtime.stdout.write(
    serializeEnvelope({
      command: commandIdOf(argv),
      data: sanitizer.deep(data),
      errors: sanitizer.deep(errors) as typeof errors,
      ok: exitCode === EXIT_CODE.ok,
      warnings: sanitizer.deep(warnings) as typeof warnings,
    }),
  );

  return exitCode;
};
