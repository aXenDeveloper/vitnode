import { execFileSync, spawn } from "node:child_process";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
} from "node:fs";
import { dirname, join, sep } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { stripVTControlCharacters } from "node:util";

import type { ReasonCode } from "../errors.ts";

import { throwIfAborted, VerificationError } from "../errors.ts";

const KEPT_OUTPUT = 512 * 1024;
const INTERRUPT_GRACE_MS = 8000;
const TERMINATE_GRACE_MS = 3000;
const POLL_MS = 100;

export interface ProcessExit {
  code: null | number;
  signal: NodeJS.Signals | null;
}

export interface ManagedProcess {
  exited: Promise<ProcessExit>;
  hasExited: () => boolean;
  /** The last 512 KiB of stdout and stderr; the log file has all of it. */
  output: () => string;
  /** `-1` when the command could not be started. */
  pid: number;
  /** Stops the whole tree. `forced` counts what had to be killed. */
  stop: () => Promise<{ forced: number }>;
  tail: (lines: number) => string;
}

/** What to type once a question is on screen. */
export interface PromptAnswer {
  /** Keys as a terminal sends them: `\r` for Enter, `\x1b[B` for down. */
  keys: string;
  question: RegExp;
}

export interface ProcessOptions {
  /**
   * Questions to answer on stdin, in the order they are asked. Stdin ends after
   * the last one, and is closed from the start without any.
   */
  answers?: readonly PromptAnswer[];
  args: readonly string[];
  command: string;
  cwd: string;
  env: Record<string, string>;
  logFile: string;
  /**
   * The generated project, or another folder only this process tree works in.
   * On Linux a process left behind with its working directory in here is
   * stopped too: Turbo starts tasks in sessions of their own.
   */
  runDirectory: string;
}

/** One row of the process table. `pid` and `started` together never repeat. */
interface ProcessRow {
  pgid: number;
  pid: number;
  ppid: number;
  started: string;
  terminal: boolean;
}

export interface ProcessIdentity {
  pid: number;
  started: string;
}

const linuxRows = (): ProcessRow[] =>
  readdirSync("/proc")
    .filter(name => /^\d+$/.test(name))
    .flatMap(name => {
      try {
        const stat = readFileSync(`/proc/${name}/stat`, "utf8");
        // The command in parentheses may hold spaces and parentheses itself.
        const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
        if (fields[0] === "Z" || fields[0] === "X") return [];

        return [
          {
            pgid: Number(fields[2]),
            pid: Number(name),
            ppid: Number(fields[1]),
            started: fields[19],
            terminal: fields[4] !== "0",
          },
        ];
      } catch {
        return [];
      }
    });

const psRows = (): ProcessRow[] =>
  execFileSync("ps", ["-A", "-o", "pid=,ppid=,pgid=,stat=,tty=,lstart="], {
    encoding: "utf8",
    env: { ...process.env, LC_ALL: "C" },
  })
    .split("\n")
    .flatMap(line => {
      const [pid, ppid, pgid, stat, tty, ...started] = line.trim().split(/\s+/);
      if (!pid || stat.startsWith("Z")) return [];

      return [
        {
          pgid: Number(pgid),
          pid: Number(pid),
          ppid: Number(ppid),
          started: started.join(" "),
          terminal: !tty.startsWith("?"),
        },
      ];
    });

const processRows = (): ProcessRow[] =>
  process.platform === "linux" ? linuxRows() : psRows();

const identityOf = ({ pid, started }: ProcessIdentity): string =>
  `${pid}@${started}`;

/** The process running as `pid` now, or `null`. */
export const identifyProcess = (pid: number): null | ProcessIdentity => {
  const row = processRows().find(candidate => candidate.pid === pid);

  return row ? { pid, started: row.started } : null;
};

/** Whether this very process still runs, not another one that got its pid. */
export const isRunning = ({ pid, started }: ProcessIdentity): boolean =>
  identifyProcess(pid)?.started === started;

/**
 * Whether a process works inside `directory` and may be stopped for it. A
 * process with a terminal is somebody's shell, and a folder with a
 * `postmaster.pid` is the run's own PostgreSQL, which has its own shutdown.
 */
const worksIn = (row: ProcessRow, directory: string): boolean => {
  if (process.platform !== "linux" || row.terminal) return false;
  try {
    const cwd = readlinkSync(`/proc/${row.pid}/cwd`).replace(
      / \(deleted\)$/,
      "",
    );

    return (
      (cwd === directory || cwd.startsWith(directory + sep)) &&
      !existsSync(join(cwd, "postmaster.pid"))
    );
  } catch {
    return false;
  }
};

const realDirectory = (path: string): string => {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
};

const signalProcess = (pid: number, signal: NodeJS.Signals): void => {
  try {
    process.kill(pid, signal);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
  }
};

/**
 * Stops process trees: SIGINT to the groups, as Ctrl+C does, then SIGTERM and
 * SIGKILL to whatever is left. A process counts as part of the tree when it was
 * a descendant at any point since the stop began, shares a root's group, or
 * works inside `directory`.
 */
export const stopTrees = async ({
  directory,
  roots,
}: {
  directory?: string;
  roots: readonly ProcessIdentity[];
}): Promise<{ forced: number }> => {
  const known = new Set(roots.map(identityOf));
  const folder = directory === undefined ? undefined : realDirectory(directory);

  const survivors = (): ProcessRow[] => {
    const rows = processRows();
    // A group outlives its leader, and its number stays taken while it does.
    // Only a leader that is somebody else means that the number was reused.
    const ownGroups = new Set(
      roots
        .filter(root =>
          rows.every(
            row => row.pid !== root.pid || row.started === root.started,
          ),
        )
        .map(root => root.pid),
    );
    for (let grew = true; grew;) {
      grew = false;
      const parents = new Set(
        rows.filter(row => known.has(identityOf(row))).map(row => row.pid),
      );
      for (const row of rows) {
        if (row.pid === process.pid || known.has(identityOf(row))) continue;
        if (
          parents.has(row.ppid) ||
          ownGroups.has(row.pgid) ||
          (folder !== undefined && worksIn(row, folder))
        ) {
          known.add(identityOf(row));
          grew = true;
        }
      }
    }

    return rows.filter(row => known.has(identityOf(row)));
  };

  const waitUntilGone = async (graceMs: number): Promise<ProcessRow[]> => {
    const end = Date.now() + graceMs;
    for (;;) {
      const alive = survivors();
      if (alive.length === 0 || Date.now() >= end) return alive;
      await sleep(POLL_MS);
    }
  };

  let alive = survivors();
  if (alive.length === 0) return { forced: 0 };

  const leaders = new Set(roots.map(root => root.pid));
  const inGroup = alive.filter(row => leaders.has(row.pgid));
  for (const pgid of new Set(inGroup.map(row => row.pgid))) {
    signalProcess(-pgid, "SIGINT");
  }
  if (inGroup.length > 0) alive = await waitUntilGone(INTERRUPT_GRACE_MS);

  alive.forEach(row => signalProcess(row.pid, "SIGTERM"));
  alive = await waitUntilGone(TERMINATE_GRACE_MS);

  const forced = alive.length;
  // Again after the kill: a parent may have started another child meanwhile.
  for (let round = 0; alive.length > 0 && round < 10; round += 1) {
    alive.forEach(row => signalProcess(row.pid, "SIGKILL"));
    alive = await waitUntilGone(500);
  }
  if (alive.length > 0) {
    throw new VerificationError(
      "cleanup-failed",
      `Still running after SIGKILL: ${alive.map(row => row.pid).join(", ")}.`,
    );
  }

  return { forced };
};

/** Starts a command in its own process group. */
export const startProcess = ({
  answers = [],
  args,
  command,
  cwd,
  env,
  logFile,
  runDirectory,
}: ProcessOptions): ManagedProcess => {
  mkdirSync(dirname(logFile), { recursive: true });
  const log = createWriteStream(logFile, { flags: "a", mode: 0o600 });
  // A full disk must fail the command that needs the space, not the runner.
  log.on("error", () => undefined);

  let kept = "";
  const unanswered = [...answers];
  let asked = "";
  const collect = (chunk: string) => {
    kept = (kept + chunk).slice(-KEPT_OUTPUT);
    log.write(chunk);
    if (unanswered.length === 0) return;
    asked += stripVTControlCharacters(chunk);
    if (!unanswered[0].question.test(asked)) return;
    asked = "";
    child.stdin?.write(unanswered.shift()?.keys);
    if (unanswered.length === 0) child.stdin?.end();
  };

  const child = spawn(command, args, {
    cwd,
    detached: true,
    env,
    stdio: [answers.length === 0 ? "ignore" : "pipe", "pipe", "pipe"],
  });
  child.stdout?.setEncoding("utf8").on("data", collect);
  child.stderr?.setEncoding("utf8").on("data", collect);
  // A command that stopped before the last question says so by its exit.
  child.stdin?.on("error", () => undefined);
  child.once("close", () => log.end());

  const pid = child.pid ?? -1;
  const identity = pid === -1 ? null : identifyProcess(pid);
  let done = false;
  const exited = new Promise<ProcessExit>(resolve => {
    child.once("error", error => {
      if (pid !== -1) return;
      collect(`${command} could not be started: ${error.message}\n`);
      done = true;
      resolve({ code: 127, signal: null });
    });
    child.once("exit", (code, signal) => {
      done = true;
      // What the command printed last may still be in the pipe. A child it
      // left behind keeps that pipe open, so don't wait for the end of it.
      const settle = () => {
        clearTimeout(timer);
        resolve({ code, signal });
      };
      const timer = setTimeout(settle, 500);
      child.once("close", settle);
    });
  });

  let stopping: Promise<{ forced: number }> | undefined;

  return {
    exited,
    hasExited: () => done,
    output: () => kept,
    pid,
    stop: async () => {
      stopping ??= stopTrees({
        directory: runDirectory,
        roots: identity ? [identity] : [],
      });
      const result = await stopping;
      await exited;

      return result;
    },
    tail: lines => kept.trimEnd().split("\n").slice(-lines).join("\n"),
  };
};

/**
 * Runs a command to its end. When `signal` aborts, the whole tree is stopped
 * and the abort's reason is thrown. With `reason`, a non-zero exit throws too.
 */
export const runCommand = async ({
  onStart,
  reason,
  signal,
  ...options
}: ProcessOptions & {
  onStart?: (pid: number) => void;
  reason?: ReasonCode;
  signal: AbortSignal;
}): Promise<{ code: number; output: string }> => {
  throwIfAborted(signal);
  const running = startProcess(options);
  if (running.pid !== -1) onStart?.(running.pid);

  let onAbort: () => void = () => undefined;
  const aborted = new Promise<null>(resolve => {
    onAbort = () => resolve(null);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  const exit = await Promise.race([running.exited, aborted]);
  signal.removeEventListener("abort", onAbort);

  if (exit === null) {
    await running.stop();
    throwIfAborted(signal);
  }
  const code = exit?.code ?? 1;
  if (code !== 0 && reason !== undefined) {
    throw new VerificationError(
      reason,
      `${options.command} ${options.args.join(" ")} exited with code ${code}.`,
      running.tail(30).split("\n"),
    );
  }

  return { code, output: running.output() };
};
