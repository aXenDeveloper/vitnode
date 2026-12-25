import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { type Browser, isJourneyId, type JourneyId } from "./catalog.ts";

export const RUN_FORMAT_VERSION = 1;

/** Written by `e2e:serve`, for running single specs against a kept app. */
export const SERVE_FILE = join(__dirname, "../.verification/e2e-serve.json");

/** What the runner hands to Playwright. Holds a token, so it stays private. */
export interface RunFile {
  browsers: Browser[];
  /** Exactly these `<id>/<browser>` pairs, instead of every combination. */
  cases?: string[];
  /** The site compiles each page on its first visit, so everything is slow. */
  dev?: true;
  /** Ends the whole Playwright run, as a Unix time in milliseconds. */
  deadline: null | number;
  formatVersion: typeof RUN_FORMAT_VERSION;
  host: { token: string; url: string };
  ids: JourneyId[];
  /** Where the reporter writes `journeys.json` and screenshots. */
  output: string;
  runId: string;
}

const BROWSERS: readonly string[] = ["chromium", "firefox", "mobile", "webkit"];

/** Reads the run file, and refuses anything it does not fully understand. */
export const readRunFile = (): RunFile => {
  const path = process.env.E2E_RUN_FILE ?? SERVE_FILE;
  if (!existsSync(path)) {
    throw new Error(
      "The browser tests need a prepared app. Run `bun run e2e:smoke`, or `bun run e2e:serve` to keep one while you work on a spec.",
    );
  }
  const run = JSON.parse(readFileSync(path, "utf8")) as Partial<RunFile>;
  const problems = [
    run.formatVersion === RUN_FORMAT_VERSION ? "" : "formatVersion",
    Array.isArray(run.ids) && run.ids.length > 0 && run.ids.every(isJourneyId)
      ? ""
      : "ids",
    Array.isArray(run.browsers) &&
    run.browsers.length > 0 &&
    run.browsers.every(name => BROWSERS.includes(name))
      ? ""
      : "browsers",
    typeof run.host?.url === "string" && typeof run.host.token === "string"
      ? ""
      : "host",
    run.cases === undefined ||
    (Array.isArray(run.cases) &&
      run.cases.length > 0 &&
      run.cases.every(name => isJourneyId(name.split("/")[0])))
      ? ""
      : "cases",
    typeof run.output === "string" ? "" : "output",
  ].filter(name => name !== "");
  if (problems.length > 0) {
    throw new Error(`${path} is not a valid run file: ${problems.join(", ")}.`);
  }

  return run as RunFile;
};
