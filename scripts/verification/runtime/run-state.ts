import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";

import type { NativeDatabase } from "./postgres.ts";
import type { ProcessIdentity } from "./processes.ts";

import { VerificationError } from "../errors.ts";
import { execute, RUN_LABEL, WORK_PREFIX } from "./postgres.ts";
import { identifyProcess, isRunning, stopTrees } from "./processes.ts";

const STATE_FILE = "run-state.json";
const STATE_VERSION = 1;

interface RunStateFile {
  checkoutRoot: string;
  containers: string[];
  databases: NativeDatabase[];
  processes: ProcessIdentity[];
  runId: string;
  runner: ProcessIdentity;
  version: typeof STATE_VERSION;
  workDirectory: string;
}

export interface RunState {
  /** The state file, for `cleanupRun`. */
  path: string;
  recordContainer: (name: string) => void;
  recordDatabase: (database: NativeDatabase) => void;
  recordProcess: (pid: number) => void;
}

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** A new private folder for one run, the only one `cleanupRun` may delete. */
export const createWorkDirectory = (): string =>
  mkdtempSync(join(realpathSync(tmpdir()), WORK_PREFIX));

/**
 * Only folders `createWorkDirectory` made pass: a damaged or edited state file
 * must never point the cleanup at anything else.
 */
const assertWorkDirectory = (path: string): void => {
  if (
    !basename(path).startsWith(WORK_PREFIX) ||
    dirname(path) !== realpathSync(tmpdir()) ||
    (existsSync(path) && realpathSync(path) !== path)
  ) {
    throw new VerificationError(
      "cleanup-failed",
      `${path} is not a verification run’s folder, so it stays.`,
    );
  }
};

const readState = (path: string): RunStateFile => {
  const state = JSON.parse(readFileSync(path, "utf8")) as RunStateFile;
  if (
    state.version !== STATE_VERSION ||
    state.workDirectory !== dirname(path)
  ) {
    throw new VerificationError(
      "cleanup-failed",
      `${path} doesn’t describe the folder it is in.`,
    );
  }

  return state;
};

/**
 * Keeps a list of what the run started, on disk and up to date, so
 * `cleanupRun` can undo it even after the runner itself was killed.
 */
export const createRunState = ({
  checkoutRoot,
  runId,
  workDirectory,
}: {
  checkoutRoot: string;
  runId: string;
  workDirectory: string;
}): RunState => {
  assertWorkDirectory(workDirectory);
  const runner = identifyProcess(process.pid);
  if (!runner) throw new Error("The runner is missing from the process table.");
  const path = join(workDirectory, STATE_FILE);
  const state: RunStateFile = {
    checkoutRoot,
    containers: [],
    databases: [],
    processes: [],
    runId,
    runner,
    version: STATE_VERSION,
    workDirectory,
  };
  const save = () => {
    writeFileSync(`${path}.new`, JSON.stringify(state, null, 2), {
      mode: 0o600,
    });
    renameSync(`${path}.new`, path);
  };
  save();

  return {
    path,
    recordContainer: name => {
      state.containers.push(name);
      save();
    },
    recordDatabase: database => {
      state.databases.push(database);
      save();
    },
    recordProcess: pid => {
      const identity = identifyProcess(pid);
      if (!identity) return;
      state.processes.push(identity);
      save();
    },
  };
};

const stopDatabase = async ({
  dataDirectory,
  pgCtl,
}: NativeDatabase): Promise<void> => {
  const lock = join(dataDirectory, "postmaster.pid");
  if (!existsSync(lock)) return;
  // `pg_ctl` only obeys the data folder's owner.
  const { gid, uid } = statSync(dataDirectory);
  const { code, stderr } = await execute(
    pgCtl,
    ["stop", "-w", "-t", "20", "-m", "immediate", "-D", dataDirectory],
    { cwd: "/", ...(process.getuid?.() === 0 ? { gid, uid } : {}) },
  );
  // A server that was killed leaves the file behind.
  if (code !== 0 && existsSync(lock)) {
    const pid = Number(readFileSync(lock, "utf8").split("\n")[0]);
    if (identifyProcess(pid)) throw new Error(stderr.trim());
  }
};

/** `true` when a container was removed, `false` when it was already gone. */
const removeContainer = async (
  name: string,
  runId: string,
): Promise<boolean> => {
  const found = await execute("docker", [
    "inspect",
    "--format",
    `{{index .Config.Labels "${RUN_LABEL}"}}`,
    name,
  ]);
  if (found.code !== 0) {
    if (/no such (?:object|container)/i.test(found.stderr)) return false;
    throw new Error(found.stderr.trim());
  }
  if (found.stdout.trim() !== runId) {
    throw new Error("it belongs to another run");
  }
  const removed = await execute("docker", ["rm", "-f", "-v", name]);
  if (removed.code !== 0) throw new Error(removed.stderr.trim());

  return true;
};

/**
 * Stops and deletes what one run recorded, and nothing else. When a part
 * fails, the rest is still cleaned and the folder with the state file stays, so
 * the cleanup can be repeated. `keepDirectory` also leaves the folder.
 */
export const cleanupRun = async (
  statePath: string,
  { keepDirectory = false }: { keepDirectory?: boolean } = {},
): Promise<{ failed: string[]; removed: string[] }> => {
  assertWorkDirectory(dirname(statePath));
  const { containers, databases, processes, runId, workDirectory } =
    readState(statePath);
  const removed: string[] = [];
  const failed: string[] = [];
  const attempt = async (label: string, task: () => Promise<boolean>) => {
    try {
      if (await task()) removed.push(label);
    } catch (error) {
      failed.push(`${label}: ${message(error)}`);
    }
  };

  await attempt("processes", async () => {
    const roots = processes.filter(isRunning);
    const { forced } = await stopTrees({ directory: workDirectory, roots });

    return roots.length > 0 || forced > 0;
  });
  for (const database of databases) {
    await attempt(
      `database ${basename(dirname(database.dataDirectory))}`,
      async () => {
        const existed = existsSync(database.dataDirectory);
        await stopDatabase(database);

        return existed;
      },
    );
  }
  for (const name of containers) {
    await attempt(`container ${name}`, async () =>
      removeContainer(name, runId),
    );
  }
  if (failed.length === 0 && !keepDirectory) {
    await attempt("work directory", async () => {
      rmSync(workDirectory, {
        force: true,
        maxRetries: 5,
        recursive: true,
        retryDelay: 200,
      });

      return true;
    });
  }

  return { failed, removed };
};

/** State files of runs whose runner is gone. A running one is never listed. */
export const listStaleRuns = (): string[] => {
  const parent = realpathSync(tmpdir());

  return readdirSync(parent)
    .filter(name => name.startsWith(WORK_PREFIX))
    .map(name => join(parent, name, STATE_FILE))
    .filter(path => {
      try {
        return !isRunning(readState(path).runner);
      } catch {
        return false;
      }
    });
};
