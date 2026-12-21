import type { ChildProcess } from "node:child_process";

import { spawn } from "node:child_process";
import {
  closeSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { RuntimeError } from "../errors";

export type Signal = "SIGINT" | "SIGTERM";

/** `process`, as far as shutdown is concerned - injectable for tests. */
export interface SignalSource {
  off: (signal: Signal, listener: () => void) => unknown;
  once: (signal: Signal, listener: () => void) => unknown;
}

/** Resolves with the first of SIGINT or SIGTERM, then stops listening. */
export const waitForShutdownSignal = async (
  signals: SignalSource,
): Promise<Signal> =>
  new Promise(resolve => {
    const onInt = () => {
      cleanup();
      resolve("SIGINT");
    };
    const onTerm = () => {
      cleanup();
      resolve("SIGTERM");
    };
    const cleanup = () => {
      signals.off("SIGINT", onInt);
      signals.off("SIGTERM", onTerm);
    };

    signals.once("SIGINT", onInt);
    signals.once("SIGTERM", onTerm);
  });

export interface RunProcessOptions {
  args: readonly string[];
  /**
   * `true` keeps stdout and stderr off the terminal: `runProcess` collects them
   * into `output`, for steps whose output only matters when they fail, and a
   * `ProcessGroup` discards them.
   */
  capture?: boolean;
  command: string;
  cwd: string;
  env?: NodeJS.ProcessEnv;
  /**
   * How much captured output `runProcess` keeps, in characters, from the end.
   * Defaults to 256 KiB - the end of a long log is where the error usually is.
   * `Infinity` for output that is one document to parse, such as drizzle-kit's
   * JSON plan, which a fresh database makes larger than that.
   */
  maxOutput?: number;
}

export interface ProcessResult {
  code: number;
  output: string;
}

/** Keeps the end of a long log, which is where the error usually is. */
const MAX_OUTPUT = 256 * 1024;

const spawnChild = (
  options: RunProcessOptions,
  stdio: "inherit" | "pipe",
): ChildProcess =>
  // Never `shell: true`: every command here is an absolute executable - Node
  // itself, running a package's resolved bin script - so there is nothing for
  // a shell to resolve, quote or get wrong on Windows.
  spawn(options.command, [...options.args], {
    cwd: options.cwd,
    env: options.env ?? process.env,
    shell: false,
    stdio: stdio === "inherit" ? "inherit" : ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

/**
 * Runs a command to completion.
 *
 * Captured output goes to a temporary file, not a pipe: Node writes to a pipe
 * asynchronously, so a child that calls `process.exit()` right after printing
 * - drizzle-kit does - loses everything past the pipe buffer (64 KiB), and
 * its JSON plan with it. Writes to a file are synchronous.
 *
 * Resolves with the exit code rather than rejecting on a non-zero one: whether
 * that is an error, and how to explain it, is the caller's decision. Rejects
 * only when the process could not be started at all.
 */
export const runProcess = async (
  options: RunProcessOptions,
): Promise<ProcessResult> => {
  const captureDir = options.capture
    ? mkdtempSync(join(tmpdir(), "vitnode-output-"))
    : null;
  const captureFile =
    captureDir === null ? null : join(captureDir, "output.log");
  const fd = captureFile === null ? null : openSync(captureFile, "w");

  // A child that fails to start emits both "error" and "close", so the file
  // is read once and the result kept.
  let captured: string | undefined;
  const readOutput = (): string => {
    if (captureFile === null || captureDir === null) return "";
    if (captured !== undefined) return captured;
    const output = readFileSync(captureFile, "utf8");
    rmSync(captureDir, { force: true, recursive: true });
    const maxOutput = options.maxOutput ?? MAX_OUTPUT;
    captured = output.length > maxOutput ? output.slice(-maxOutput) : output;

    return captured;
  };

  return new Promise((resolve, reject) => {
    const child = spawn(options.command, [...options.args], {
      cwd: options.cwd,
      env: options.env ?? process.env,
      shell: false,
      stdio: fd === null ? "inherit" : ["ignore", fd, fd],
      windowsHide: true,
    });
    // The child holds its own copy of the descriptor.
    if (fd !== null) closeSync(fd);

    child.once("error", error => {
      readOutput();
      reject(
        new RuntimeError(`Could not start ${options.command}.`, {
          cause: error,
        }),
      );
    });
    child.once("close", (code, signal) => {
      resolve({
        code: code ?? (signal === null ? 0 : 1),
        output: readOutput(),
      });
    });
  });
};

/** How long a child gets to exit cleanly before it is killed outright. */
const KILL_TIMEOUT_MS = 5000;

/**
 * Long-running children that live and die together.
 *
 * `vitnode dev` starts several watchers; when one of them exits, or the
 * developer presses Ctrl+C, every one of them has to go - an orphaned `tsc -w`
 * holding a terminal open is exactly what a dev command must never leave
 * behind.
 */
export class ProcessGroup {
  private readonly children = new Set<ChildProcess>();

  /**
   * One promise per child, created the moment it is spawned - so a child that
   * exits before anyone asks (a server crashing during boot) is still seen.
   */
  private readonly exits: Promise<number>[] = [];

  /** Resolves with the exit code of whichever child exits first. */
  async firstExit(): Promise<number> {
    return Promise.race(this.exits);
  }

  spawn(options: RunProcessOptions): ChildProcess {
    const child = spawnChild(options, options.capture ? "pipe" : "inherit");
    // Nothing reads a long-running child's output, so drain it - a full pipe
    // would stall the child.
    child.stdout?.resume();
    child.stderr?.resume();
    this.children.add(child);
    this.exits.push(
      new Promise(resolve => {
        child.once("exit", code => {
          this.children.delete(child);
          resolve(code ?? 1);
        });
        child.once("error", () => {
          this.children.delete(child);
          resolve(1);
        });
      }),
    );

    return child;
  }

  /** SIGTERM to every child, then SIGKILL to whatever is still running. */
  async stop(): Promise<void> {
    const running = [...this.children].filter(
      child => child.exitCode === null && child.signalCode === null,
    );

    await Promise.all(
      running.map(
        async child =>
          new Promise<void>(resolve => {
            const timer = setTimeout(() => {
              child.kill("SIGKILL");
              resolve();
            }, KILL_TIMEOUT_MS);
            timer.unref();

            child.once("exit", () => {
              clearTimeout(timer);
              resolve();
            });
            child.kill("SIGTERM");
          }),
      ),
    );
    this.children.clear();
  }
}
