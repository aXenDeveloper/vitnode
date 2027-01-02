import { spawn } from "node:child_process";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

import type { Env } from "../context";
import type { Project } from "../project/project";

import { errorMessage, RuntimeError } from "../errors";
import { resolveBin } from "../project/packages";
import { runProcess } from "../project/processes";
import { owningWorkspace } from "../project/roots";
import { canConnect } from "../start/wait-for-port";
import { stripAnsi } from "../ui/colors";
import { freshShellEnv, readEnvFile } from "./environment";
import { processStart } from "./process-identity";
import { changedSource, modifiedAt } from "./sources";

const START_TIMEOUT_MS = 5 * 60_000;
const STOP_TIMEOUT_MS = 8000;
const LOG_LINES = 20;
const DEFAULT_PORT = 3000;

/** The server an earlier `vitnode check` left running. */
interface ServerRecord {
  /** When the build it serves was made. */
  builtAt: null | number;
  pid: number;
  port: number;
  /** See {@link processStart}. */
  processStart: string;
  startedAt: number;
}

export interface RunningServer {
  /** What started it, for a server this command started now. */
  command?: string;
  /** Only for a server this command started. */
  pid?: number;
  /** How it came to run. */
  state: "foreign" | "kept" | "restarted" | "started";
  /** Why a running server was replaced, or what a foreign one does not serve yet. */
  staleFile?: string;
}

const sleep = async (ms: number) =>
  new Promise(resolve => setTimeout(resolve, ms));

/** `.vitnode/check` in the app, which Git ignores by the file it holds. */
export const checkFolder = (root: string): string => {
  const folder = join(root, ".vitnode", "check");
  mkdirSync(folder, { recursive: true });
  const ignore = join(folder, ".gitignore");
  if (!existsSync(ignore)) writeFileSync(ignore, "*\n");

  return folder;
};

export const logFile = (root: string): string =>
  join(root, ".vitnode", "check", "server.log");

const recordFile = (root: string): string =>
  join(root, ".vitnode", "check", "server.json");

const buildFile = (root: string): string => join(root, ".output", "nitro.json");

const builtAt = (root: string): null | number => modifiedAt(buildFile(root));

/** The recorded server, if that very process still runs. */
const readRecord = (
  root: string,
  platform: NodeJS.Platform,
  file = recordFile(root),
): null | ServerRecord => {
  try {
    const record = JSON.parse(readFileSync(file, "utf8")) as ServerRecord;
    if (!Number.isInteger(record.pid) || record.pid < 2) return null;

    return processStart(record.pid, platform) === record.processStart
      ? record
      : null;
  } catch {
    return null;
  }
};

/** Signals the server and everything it started. */
const signalServer = (
  pid: number,
  signal: "SIGKILL" | "SIGTERM",
  platform: NodeJS.Platform,
): void => {
  if (platform === "win32") {
    spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
    }).on("error", () => undefined);

    return;
  }
  try {
    process.kill(-pid, signal);
  } catch {
    // Nothing of it is left.
  }
};

const endServer = async (
  record: Pick<ServerRecord, "pid" | "processStart">,
  platform: NodeJS.Platform,
): Promise<void> => {
  const runs = () => processStart(record.pid, platform) === record.processStart;
  const deadline = Date.now() + STOP_TIMEOUT_MS;
  signalServer(record.pid, "SIGTERM", platform);
  while (runs() && Date.now() < deadline) await sleep(100);
  if (platform !== "win32") signalServer(record.pid, "SIGKILL", platform);
};

/** Stops the server an earlier check started. `null` when there is none. */
export const stopServer = async (
  root: string,
  platform: NodeJS.Platform,
): Promise<null | { pid: number; port: number }> => {
  const record = readRecord(root, platform);
  if (record !== null) await endServer(record, platform);
  rmSync(recordFile(root), { force: true });

  return record;
};

const startFile = (root: string): string =>
  join(root, ".vitnode", "check", "start.json");

/**
 * Notes the running `vitnode start` of the app, so that `check --stop` finds
 * it. Resolves with what forgets it again. A server on a read-only disk is not
 * noted.
 */
export const noteStart = (
  root: string,
  port: number,
  platform: NodeJS.Platform,
): (() => void) => {
  const identity = processStart(process.pid, platform);
  if (identity === null) return () => undefined;
  try {
    checkFolder(root);
    writeFileSync(
      startFile(root),
      JSON.stringify({ pid: process.pid, port, processStart: identity }),
      { mode: 0o600 },
    );
  } catch {
    return () => undefined;
  }

  return () => {
    rmSync(startFile(root), { force: true });
  };
};

/**
 * Stops the `vitnode start` of this app that somebody ran, such as through
 * `./start.sh`. Only that process is asked to end, and it ends its own server:
 * it may share its process group with the shell it was typed in.
 */
export const stopStarted = async (
  root: string,
  platform: NodeJS.Platform,
): Promise<null | { pid: number; port: number }> => {
  const record = readRecord(root, platform, startFile(root));
  if (record === null) return null;
  try {
    process.kill(record.pid, "SIGTERM");
  } catch {
    return null;
  }
  const deadline = Date.now() + STOP_TIMEOUT_MS;
  while (
    processStart(record.pid, platform) === record.processStart &&
    Date.now() < deadline
  ) {
    await sleep(100);
  }

  return record;
};

/** The end of a log without what does not help: colors, blank lines, library frames. */
export const usefulTail = (log: string, limit = LOG_LINES): string[] =>
  stripAnsi(log)
    .split(/\r?\n|\r/)
    .map(line => line.trimEnd())
    .filter(
      line =>
        line.trim() !== "" &&
        !/^\s+at .*(?:node:|node_modules|\.output\/)/.test(line),
    )
    .slice(-limit)
    .map(line => (line.length > 300 ? `${line.slice(0, 300)}…` : line));

/** `start.sh` of the app, or of the workspace it belongs to. */
const findStartScript = (
  root: string,
  platform: NodeJS.Platform,
): null | string => {
  if (platform === "win32") return null;
  const folders = [root, owningWorkspace(root)];

  return (
    folders
      .flatMap(folder => (folder === null ? [] : [join(folder, "start.sh")]))
      .find(file => existsSync(file)) ?? null
  );
};

const launchCommand = async (
  project: Project,
  env: Record<string, string>,
  platform: NodeJS.Platform,
): Promise<{ args: string[]; command: string; cwd: string; label: string }> => {
  const { root } = project;
  const script = findStartScript(root, platform);
  if (script !== null) {
    const built = builtAt(root);
    // Older ones don't know of `plugins`, but they build what has no build.
    if (built !== null && changedSource(root, built) !== null) {
      rmSync(buildFile(root));
    }

    return {
      args: [],
      command: script,
      cwd: dirname(script),
      label: "./start.sh",
    };
  }

  const cli = resolveBin(root, "@vitnode/api", "vitnode");
  const built = builtAt(root);
  if (built === null || changedSource(root, built) !== null) {
    const build = await runProcess({
      args: [cli, "build", "--plain"],
      capture: true,
      command: process.execPath,
      cwd: root,
      env,
    });
    if (build.code !== 0) {
      throw new RuntimeError("The app does not build.", {
        code: "check.build_failed",
        details: usefulTail(build.output, LOG_LINES * 2),
      });
    }
  }

  return {
    args: [cli, "start", "--plain"],
    command: process.execPath,
    cwd: root,
    label: "vitnode start",
  };
};

const answers = async (origin: URL): Promise<boolean> => {
  try {
    const response = await fetch(origin, {
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    await response.body?.cancel();

    return true;
  } catch {
    return false;
  }
};

const launch = async ({
  env,
  origin,
  platform,
  port,
  project,
}: {
  env: Env;
  origin: URL;
  platform: NodeJS.Platform;
  port: number;
  project: Project;
}): Promise<{ command: string; pid: number }> => {
  const { root } = project;
  const freshEnv = freshShellEnv(env);
  const ownPort = Number(readEnvFile(root).PORT ?? DEFAULT_PORT);
  if (port !== ownPort) freshEnv.PORT = String(port);

  checkFolder(root);
  const log = logFile(root);
  const startedAt = Date.now();
  const { args, command, cwd, label } = await launchCommand(
    project,
    freshEnv,
    platform,
  );
  rmSync(log, { force: true });
  const output = openSync(log, "w", 0o600);
  const child = spawn(command, args, {
    cwd,
    // Its own process group: it outlives this command and is stopped as one.
    detached: true,
    env: freshEnv,
    stdio: ["ignore", output, output],
    windowsHide: true,
  });
  closeSync(output);

  let ended: null | string = null;
  child.once("error", error => {
    ended = errorMessage(error);
  });
  child.once("exit", code => {
    ended ??= `It exited with code ${String(code ?? 1)}.`;
  });
  child.unref();

  const fail = (reason: string) => {
    const details = usefulTail(readFileSync(log, "utf8"));

    return new RuntimeError(`The app did not start. ${reason}`, {
      code: "check.start_failed",
      details,
      ...(details.some(line => line.includes("Build failed"))
        ? {}
        : {
            hint: "It was started like in a new terminal: settings that are only exported in this shell belong in .env.",
          }),
    });
  };

  const { pid } = child;
  const identity = pid === undefined ? null : processStart(pid, platform);
  if (pid === undefined || identity === null) {
    await sleep(50);
    throw fail(ended ?? "The process ended at once.");
  }
  const record = { pid, processStart: identity };
  const save = (built: null | number) => {
    writeFileSync(
      recordFile(root),
      JSON.stringify({
        ...record,
        builtAt: built,
        port,
        startedAt,
      } satisfies ServerRecord),
      { mode: 0o600 },
    );
  };
  save(null);

  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!(await answers(origin))) {
    if (ended !== null || Date.now() > deadline) {
      await endServer(record, platform);
      rmSync(recordFile(root), { force: true });
      throw fail(
        ended ??
          `Nothing answered on ${origin.origin} within ${String(START_TIMEOUT_MS / 60_000)} minutes.`,
      );
    }
    await sleep(200);
  }
  save(builtAt(root));

  return { command: label, pid };
};

/** Whether the page comes from `vitnode dev`, which reloads changed files itself. */
const isDevelopmentServer = async (origin: URL): Promise<boolean> => {
  try {
    const response = await fetch(new URL("/@vite/client", origin), {
      redirect: "manual",
      signal: AbortSignal.timeout(5000),
    });
    const type = response.headers.get("content-type") ?? "";
    await response.body?.cancel();

    return response.ok && type.includes("javascript");
  } catch {
    return false;
  }
};

/**
 * Makes sure the app answers on `origin` and serves the current sources. Only
 * a server this command started is ever stopped.
 */
export const ensureServer = async (options: {
  env: Env;
  /** Called before the app is built and started, or started again. */
  onStart: (isRestart: boolean) => void;
  origin: URL;
  platform: NodeJS.Platform;
  port: number;
  project: Project;
}): Promise<RunningServer> => {
  const { onStart, origin, platform, port, project } = options;
  const { root } = project;
  const listening = await canConnect(
    port,
    origin.hostname.replace(/^\[|\]$/g, ""),
  );
  const record = readRecord(root, platform);
  const own = record?.port === port ? record : null;

  if (listening && own === null) {
    const built = builtAt(root);
    const staleFile =
      built === null || (await isDevelopmentServer(origin))
        ? null
        : changedSource(root, built);

    return { state: "foreign", ...(staleFile === null ? {} : { staleFile }) };
  }

  const staleFile =
    own === null
      ? null
      : (changedSource(root, own.startedAt, { migrations: true }) ??
        (builtAt(root) === own.builtAt ? null : ".output"));
  if (listening && own !== null && staleFile === null) {
    return { pid: own.pid, state: "kept" };
  }

  onStart(staleFile !== null);
  if (record !== null) await stopServer(root, platform);
  const launched = await launch(options);

  return staleFile === null
    ? { ...launched, state: "started" }
    : { ...launched, staleFile, state: "restarted" };
};
