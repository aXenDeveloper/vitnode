import { config as loadEnv } from "dotenv";
import { closeSync, writeSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type {
  runTrial as RunTrial,
  TrialOptions,
} from "../src/trial/engine.server";
import type { TrialMessage } from "./cli/check/trial";

import { RESULT_FD } from "./cli/check/trial";
import { createDatabaseServices } from "./cli/db/database";
import { errorMessage } from "./cli/errors";
import { resolveFromProject } from "./cli/project/packages";
import { getConfig } from "./get-config";

const ENGINE = "@vitnode/api/trial/engine.server";

/**
 * The process `vitnode check --try` runs the app's API in: `trial.js <app>
 * [--allow-remote-database]`. It gets ready first, waits for a line on its
 * input, and answers with one JSON message. When the input closes, because the
 * command was stopped, everything is undone.
 */
const [, , root = process.cwd(), ...flags] = process.argv;

// The settings of the app that has the API, where that is another one than the
// command runs in.
loadEnv({ path: join(root, ".env"), quiet: true });

const answer = (message: TrialMessage): void => {
  writeSync(RESULT_FD, JSON.stringify(message));
  closeSync(RESULT_FD);
};

const load = async (): Promise<{
  options: Pick<TrialOptions, "config">;
  runTrial: typeof RunTrial;
}> => {
  // Writes the generated registries the app's config imports.
  await createDatabaseServices(root).drizzleConfig();
  const [{ runTrial }, config] = await Promise.all([
    import(pathToFileURL(resolveFromProject(root, ENGINE)).href) as Promise<{
      runTrial: typeof RunTrial;
    }>,
    getConfig({ baseDir: root, type: "api.config" }),
  ]);

  return { options: { config }, runTrial };
};

const stopped = new AbortController();
const started = new Promise<void>(resolve => {
  process.stdin.once("data", () => {
    resolve();
  });
  process.stdin.once("end", () => {
    stopped.abort();
    resolve();
  });
});
// Ctrl+C reaches the whole group; the command closes the input right after.
process.on("SIGINT", () => undefined);

try {
  const { options, runTrial } = await load();
  await started;
  stopped.signal.throwIfAborted();
  answer({
    result: await runTrial({
      ...options,
      allowRemoteDatabase: flags.includes("--allow-remote-database"),
      signal: stopped.signal,
    }),
  });
} catch (error) {
  // The engine lives in the app's copy of the package, so its class is another.
  const skipped = error instanceof Error && error.name === "TrialSkipped";
  answer(
    skipped ? { skipped: error.message } : { failed: errorMessage(error) },
  );
}
// Timers and connections of the app's plugins may still hold the process.
process.exit(0);
