import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import type { TrialResult } from "../../../src/trial/findings";
import type { Env } from "../context";

import { stripAnsi } from "../ui/colors";
import { plural } from "../ui/format";

/** Where the trial's process writes its answer, apart from what the app prints. */
export const RESULT_FD = 3;

const SCRIPT = fileURLToPath(new URL("trial.js", import.meta.url));
const TIMEOUT_MS = 60_000;
/** More lines than this are left out of a failure. */
const MAX_LOG_LINES = 12;

/** The one answer of the trial's process. */
export type TrialMessage =
  | { failed: string }
  | {
      /** Why a request answered 500, from the API's own log. */
      causes?: string[];
      result: TrialResult;
    }
  | { skipped: string };

export interface PendingTrial {
  /** Lets it touch the database. Until then it only loads the app. */
  run: () => Promise<TrialMessage>;
  /** Ends it, and waits until Postgres undid what it wrote. */
  stop: () => Promise<void>;
}

const readMessage = (answer: string, log: string): TrialMessage => {
  try {
    const message = JSON.parse(answer) as TrialMessage;

    return "result" in message
      ? {
          ...message,
          causes: [
            ...new Set(
              [...stripAnsi(log).matchAll(/Unhandled error: (.+)/g)].map(
                ([, cause]) => cause,
              ),
            ),
          ],
        }
      : message;
  } catch {
    const lines = stripAnsi(log)
      .split("\n")
      .filter(line => line.trim() !== "")
      .slice(-MAX_LOG_LINES);

    return { failed: ["its process ended early", ...lines].join("\n  ") };
  }
};

/**
 * Loads the app in a process of its own. When this one ends for any reason, the
 * other sees its input close and undoes everything; if it dies as well,
 * Postgres does.
 */
export const prepareTrial = ({
  allowRemoteDatabase,
  env,
  onOutput,
  root,
}: {
  allowRemoteDatabase: boolean;
  env: Env;
  /** What the app prints meanwhile. */
  onOutput?: (text: string) => void;
  root: string;
}): PendingTrial => {
  const child = spawn(
    process.execPath,
    [SCRIPT, root, ...(allowRemoteDatabase ? ["--allow-remote-database"] : [])],
    {
      cwd: root,
      // As the site it is compared with runs: with its rate limits.
      env: { ...env, NODE_ENV: "production" },
      stdio: ["pipe", "pipe", "pipe", "pipe"],
      windowsHide: true,
    },
  );
  let answer = "";
  let log = "";
  const [input, output, errors, result] = child.stdio;
  result?.on("data", (chunk: Buffer) => {
    answer += chunk.toString();
  });
  for (const stream of [output, errors]) {
    stream?.on("data", (chunk: Buffer) => {
      log += chunk.toString();
      onOutput?.(chunk.toString());
    });
  }
  // It may be gone by the time it is told to start.
  input?.on("error", () => undefined);
  const ended = new Promise<void>(resolve => {
    child.once("error", error => {
      log += error.message;
      resolve();
    });
    child.once("close", () => {
      resolve();
    });
  });
  let stopped = false;
  const end = async () => {
    input?.end();
    await ended;
  };

  return {
    run: async () => {
      input?.write("run\n");
      const timer = setTimeout(() => void end(), TIMEOUT_MS);
      await ended;
      clearTimeout(timer);
      // Nobody is there to read what an interrupted trial found.
      if (stopped) return new Promise(() => undefined);

      return readMessage(answer, log);
    },
    stop: async () => {
      stopped = true;
      await end();
    },
  };
};

/** More lines than this say little that the first ones don't. */
const MAX_RESULT_LINES = 12;

const MAX_CAUSES = 3;

const limited = (lines: readonly string[], noun: string): string[] =>
  lines.length > MAX_RESULT_LINES
    ? [
        ...lines.slice(0, MAX_RESULT_LINES),
        `  and ${plural(lines.length - MAX_RESULT_LINES, noun)} more`,
      ]
    : [...lines];

/** What the trial says, and how many problems it counts as. */
export const renderTrial = (
  message: TrialMessage,
  {
    features = [],
    isRequired = true,
  }: {
    /** Only these in full: the features the run is about. */
    features?: readonly string[];
    /** Whether somebody asked for a trial, so that a run without one is not fine. */
    isRequired?: boolean;
  } = {},
): { lines: string[]; problems: number } => {
  if ("skipped" in message) {
    return isRequired
      ? { lines: [`! Nothing was tried: ${message.skipped}.`], problems: 1 }
      : {
          lines: [`Pages only, nothing was tried: ${message.skipped}.`],
          problems: 0,
        };
  }
  if ("failed" in message) {
    return { lines: [`! The trial failed: ${message.failed}`], problems: 1 };
  }
  const { problems } = message.result;
  const own = message.result.lines.filter(({ label }) =>
    features.includes(label.slice(1)),
  );
  const lines = own.length > 0 ? own : message.result.lines;
  const others = message.result.lines.filter(line => !lines.includes(line));
  const width = Math.max(...lines.map(({ label }) => label.length)) + 2;

  return {
    lines: [
      `Tried through the API${own.length > 0 ? ` (/api/features${own[0].label}/<table>, then /<id>/<action>)` : ""} as temporary members, then rolled back:`,
      ...limited(
        lines.map(({ label, text }) => `  ${label.padEnd(width)}${text}`),
        "part",
      ),
      ...(others.length > 0
        ? [`  Also tried: ${others.map(({ label }) => label).join(", ")}`]
        : []),
      ...(message.result.inventory === undefined
        ? []
        : [`On the site, as before: ${message.result.inventory}`]),
      ...(own.length > 0
        ? [
            `Administrators also manage it at ${own.map(({ label }) => `/admin/features${label}`).join(", ")}`,
          ]
        : []),
      ...limited(
        problems.map(problem => `! ${problem}`),
        "problem",
      ),
      ...(message.causes ?? [])
        .slice(0, MAX_CAUSES)
        .map(cause => `  the API logged: ${cause}`),
    ],
    problems: problems.length,
  };
};
