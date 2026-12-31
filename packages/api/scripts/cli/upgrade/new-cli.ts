import { join } from "node:path";

import type { ResultEnvelope } from "../json/result";
import type { ProjectInspection } from "../project/context";
import type { ProcessResult } from "../project/processes";
import type { UpgradeAdapters } from "./sources";

import { API_PACKAGE } from "../../../src/framework/plugin-routes/core";
import { ConfigError } from "../errors";
import { findPackageDir, resolveBin } from "../project/packages";

/** An app that has the `vitnode` binary: the current one, else the API's. */
export const cliFolderOf = ({ context, root }: ProjectInspection): string => {
  const { apps, paths } = context;
  const folder = [
    paths.current,
    paths.api,
    paths.web,
    ...apps.map(({ path }) => path),
  ].find(
    path =>
      path !== null && findPackageDir(join(root, path), API_PACKAGE) !== null,
  );
  if (folder == null) {
    throw new ConfigError("@vitnode/api isn't installed in any app.", {
      code: "upgrade.not_installed",
      hint: "Install the project's dependencies first.",
    });
  }

  return join(root, folder);
};

/** One line of JSON a CLI printed, or `null` when it printed something else. */
const envelopeIn = (output: string): null | ResultEnvelope => {
  const start = output.indexOf('{\n  "schemaVersion"');
  try {
    return JSON.parse(output.slice(Math.max(start, 0))) as ResultEnvelope;
  } catch {
    return null;
  }
};

/**
 * Runs the project's installed `vitnode` in a process of its own. After an
 * install that is new code, and the running CLI is still the old one.
 */
export const runInstalledCli = async (
  run: UpgradeAdapters["run"],
  cwd: string,
  args: readonly string[],
): Promise<ProcessResult & { envelope: null | ResultEnvelope }> => {
  const result = await run({
    args: [resolveBin(cwd, API_PACKAGE, "vitnode"), ...args],
    capture: true,
    command: process.execPath,
    cwd,
    maxOutput: Infinity,
  });

  return {
    ...result,
    envelope: args.includes("--json") ? envelopeIn(result.output) : null,
  };
};

/** The end of a log: where an error usually is. */
export const lastLines = (output: string, count = 12): string[] =>
  output
    .split(/\r?\n/)
    .map(line => line.trimEnd())
    .filter(line => line !== "")
    .slice(-count);
