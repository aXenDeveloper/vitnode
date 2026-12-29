#!/usr/bin/env node
import color from "picocolors";

import type { TsdownApi } from "./cli/builder/package-build.js";

import { watchDeclarations } from "./cli/builder/declarations.js";
import {
  createPackageLogger,
  watchPackage,
} from "./cli/builder/package-build.js";
import { errorMessage, isCliError } from "./cli/errors.js";
import { importFromProject } from "./cli/project/packages.js";

/**
 * `vitnode dev` in a plugin package runs this file as a child process, over the
 * package in the working directory. It keeps `dist/src` current in two parts:
 *
 * - **JavaScript and assets** - tsdown in watch mode, rebuilt within
 *   milliseconds of a save. This is what an app reloads.
 * - **Declarations** - written by `tsc`, which follows a moment later. With
 *   `--declarations=sync` a `tsc --watch` started by `vitnode dev` type checks
 *   and emits them, and this process only copies them into `dist/src`. With
 *   `--declarations=emit` nothing type checks, and this process runs
 *   `tsc --noCheck` after a burst of edits. Emitters share two slots per
 *   workspace by default (`VITNODE_DEV_DECLARATION_JOBS`).
 *
 * Either way the compiler is a process of its own, so a JavaScript rebuild
 * never waits for it.
 *
 * It runs until it is stopped. A compile error is printed and the next change
 * rebuilds; only a failure to start at all - tsdown missing, a broken
 * tsconfig - exits, with a non-zero code `vitnode dev` reports.
 */
const root = process.cwd();
const emitDeclarations = process.argv.includes("--declarations=emit");

const printer =
  (tool: string, part: string) =>
  (type: "error" | "info" | "warn", message: string) => {
    const label = color.cyan(tool.padEnd(6)) + color.dim(` ${part.padEnd(5)}`);
    if (type === "info") process.stdout.write(`${label} ${message}\n`);
    else if (type === "warn")
      process.stderr.write(`${label} ${color.yellow(message)}\n`);
    else process.stderr.write(`${label} ${color.red(message)}\n`);
  };

const printJavaScript = printer("tsdown", "js");

try {
  const tsdown = await importFromProject<TsdownApi>(root, "tsdown");
  const javascript = await watchPackage({
    logger: createPackageLogger(printJavaScript),
    root,
    tsdown,
  });
  const declarations = watchDeclarations({
    emit: emitDeclarations,
    print: printer("tsc", "types"),
    root,
  });

  const stop = () => {
    void Promise.all([javascript.close(), declarations.close()]).finally(() =>
      process.exit(0),
    );
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
} catch (error) {
  printJavaScript("error", errorMessage(error));
  if (isCliError(error) && error.hint !== undefined)
    printJavaScript("error", error.hint);
  process.exit(1);
}
