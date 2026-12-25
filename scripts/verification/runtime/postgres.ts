import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  appendFileSync,
  chmodSync,
  chownSync,
  existsSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { open, rm } from "node:fs/promises";
import { connect } from "node:net";
import { delimiter, dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import { throwIfAborted, VerificationError } from "../errors.ts";
import { freePort } from "./ports.ts";

/** The image the scaffold's `docker-compose.yml` starts. */
const IMAGE = "postgres:17.12-alpine";
const USER = "vitnode";
const DATABASE = "vitnode";
const FIELD = "\u001f";
const RECORD = "\u001e";
/** The database is thrown away, so nothing has to survive a power cut. */
const FAST = [
  "fsync=off",
  "synchronous_commit=off",
  "full_page_writes=off",
  // One pool per app server, and a journey run has several at once.
  "max_connections=300",
];

export const RUN_LABEL = "vitnode.verification.run";
/** Every folder a run may delete has this prefix, see `run-state.ts`. */
export const WORK_PREFIX = "vitnode-verify-";

export type PostgresDriver = "docker" | "native";

export interface DisposablePostgres {
  /** Deletes the server and its data. */
  destroy: () => Promise<void>;
  driver: PostgresDriver;
  /** Writes one database to `file` in pg_dump's custom format. */
  dump: (database: string, file: string) => Promise<void>;
  password: string;
  port: number;
  /** Rows as text, `NULL` as an empty string. */
  query: (sql: string, database?: string) => Promise<string[][]>;
  /** Loads a dump into an existing, empty database. */
  restore: (database: string, file: string) => Promise<void>;
  /** Starts it again after `stop`, with the same port and data. */
  start: (signal: AbortSignal) => Promise<void>;
  stop: () => Promise<void>;
  /** The connection string of the server's own first database. */
  url: string;
  urlOf: (database: string) => string;
  version: string;
}

type Server = Omit<DisposablePostgres, "password" | "port" | "url" | "urlOf">;

export interface NativeDatabase {
  dataDirectory: string;
  pgCtl: string;
}

interface Result {
  code: number;
  stderr: string;
  stdout: string;
}

/** Runs a short administrative command. Never throws for a non-zero exit. */
export const execute = async (
  command: string,
  args: readonly string[],
  options: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    gid?: number;
    signal?: AbortSignal;
    timeout?: number;
    uid?: number;
  } = {},
): Promise<Result> =>
  new Promise(resolve => {
    execFile(
      command,
      args,
      { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options },
      (error, stdout, stderr) => {
        const code = !error
          ? 0
          : typeof error.code === "number"
            ? error.code
            : 1;
        resolve({ code, stderr: stderr || (error?.message ?? ""), stdout });
      },
    );
  });

const unavailable = (message: string, output = ""): VerificationError =>
  new VerificationError(
    "database-unavailable",
    message,
    output.trim() === "" ? [] : output.trim().split("\n").slice(-20),
  );

const canConnect = async (port: number): Promise<boolean> =>
  new Promise(resolve => {
    const socket = connect({ host: "127.0.0.1", port, timeout: 1000 });
    const finish = (answer: boolean) => {
      socket.destroy();
      resolve(answer);
    };
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
    socket.once("timeout", () => finish(false));
  });

const parseRows = (stdout: string): string[][] =>
  stdout === ""
    ? []
    : stdout
        .replace(/\n$/, "")
        .split(RECORD)
        .map(row => row.split(FIELD));

const psqlArgs = (sql: string, database = DATABASE): string[] => [
  "-X",
  "-q",
  "-A",
  "-t",
  "-F",
  FIELD,
  "-R",
  RECORD,
  "-v",
  "ON_ERROR_STOP=1",
  "-U",
  USER,
  "-d",
  database,
  "-c",
  sql,
];

/** Leaves out owners and grants, so a dump loads into any server of a run. */
const dumpArgs = (database: string): string[] => [
  ...["--format=custom", "--no-owner", "--no-privileges"],
  ...["-U", USER, "-d", database],
];

const restoreArgs = (database: string): string[] => [
  ...["--no-owner", "--no-privileges", "--exit-on-error"],
  ...["--single-transaction", "-U", USER, "-d", database],
];

/** Runs pg_dump or pg_restore with one file as its output or input. */
const pipeFile = async (
  command: string,
  args: string[],
  {
    env,
    input,
    output,
  }: { env: NodeJS.ProcessEnv; input?: string; output?: string },
): Promise<void> => {
  // Private: a dump has password hashes and email addresses in it.
  const handle = await open(input ?? output ?? "", input ? "r" : "wx", 0o600);
  try {
    const [code, stderr] = await new Promise<[null | number, string]>(
      (resolve, reject) => {
        const child = spawn(command, args, {
          env,
          stdio: [
            input ? handle.fd : "ignore",
            input ? "ignore" : handle.fd,
            "pipe",
          ],
          timeout: 120_000,
        });
        let errors = "";
        child.stderr?.setEncoding("utf8").on("data", (chunk: string) => {
          errors = (errors + chunk).slice(-8000);
        });
        child.once("error", reject);
        child.once("close", exit => resolve([exit, errors]));
      },
    );
    if (code !== 0)
      throw unavailable(
        `${input ? "Restoring" : "Dumping"} a database failed.`,
        stderr,
      );
  } catch (error) {
    if (output) await rm(output, { force: true });
    throw error;
  } finally {
    await handle.close();
  }
};

const rowsOf = ({ code, stderr, stdout }: Result): string[][] => {
  if (code !== 0) throw unavailable("A query failed.", stderr);

  return parseRows(stdout);
};

/** Whether Docker answers, and whether its daemon is on this machine. */
const dockerState = async (): Promise<"local" | "none" | "remote"> => {
  const timeout = 5000;
  const host =
    process.env.DOCKER_HOST ??
    (
      await execute(
        "docker",
        ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"],
        { timeout },
      )
    ).stdout.trim();
  if (host !== "" && !/^(?:unix|npipe):/.test(host)) return "remote";
  const { code, stdout } = await execute(
    "docker",
    ["version", "--format", "{{.Server.Version}}"],
    { timeout },
  );

  return code === 0 && stdout.trim() !== "" ? "local" : "none";
};

/** The folder with the server and its client tools, newest server first. */
const nativeBinaries = (): null | string => {
  const complete = (directory: string) =>
    ["initdb", "pg_ctl", "pg_dump", "pg_restore", "postgres", "psql"].every(
      name => existsSync(join(directory, name)),
    );
  const versioned = (
    parent: string,
    pattern: RegExp,
    toBin: (name: string) => string,
  ) =>
    existsSync(parent)
      ? readdirSync(parent)
          .filter(name => pattern.test(name))
          .sort(
            (a, b) =>
              parseFloat(b.replace(/^\D+/, "")) -
              parseFloat(a.replace(/^\D+/, "")),
          )
          .map(name => join(parent, toBin(name)))
      : [];
  const onPath = (process.env.PATH ?? "")
    .split(delimiter)
    .filter(directory => existsSync(join(directory, "pg_ctl")))
    .map(directory => dirname(realpathSync(join(directory, "pg_ctl"))));

  return (
    [
      ...onPath,
      ...versioned("/usr/lib/postgresql", /^\d/, name => `${name}/bin`),
      ...["/opt/homebrew/opt", "/usr/local/opt"].flatMap(parent =>
        versioned(parent, /^postgresql@\d/, name => `${name}/bin`),
      ),
    ].find(complete) ?? null
  );
};

/** PostgreSQL refuses to run as root, so root hands over to `postgres`. */
const nativeOwner = async (): Promise<{ gid?: number; uid?: number }> => {
  if (process.getuid?.() !== 0) return {};
  const [uid, gid] = await Promise.all([
    execute("id", ["-u", "postgres"]),
    execute("id", ["-g", "postgres"]),
  ]);
  if (uid.code !== 0 || gid.code !== 0) {
    throw unavailable(
      "PostgreSQL can’t run as root, and this machine has no postgres user. Run as another user or start Docker.",
    );
  }

  return { gid: Number(gid.stdout), uid: Number(uid.stdout) };
};

/**
 * Lets the `postgres` user pass through the run's own private folders. A
 * folder above them isn't ours to change.
 */
const openPathTo = (directory: string): void => {
  let current = directory;
  let insideRun = directory
    .split("/")
    .some(part => part.startsWith(WORK_PREFIX));
  for (;;) {
    const { mode } = statSync(current);
    if ((mode & 0o001) === 0) {
      if (!insideRun) {
        throw unavailable(
          `The postgres user can’t enter ${current}. Set TMPDIR to a folder it can reach, or start Docker.`,
        );
      }
      chmodSync(current, (mode & 0o777) | 0o011);
    }
    if (current.split("/").at(-1)?.startsWith(WORK_PREFIX)) insideRun = false;
    const parent = dirname(current);
    if (parent === current) return;
    current = parent;
  }
};

const startNative = async ({
  directory,
  logFile,
  onNative,
  password,
  port,
  signal,
}: {
  directory: string;
  logFile: string;
  onNative?: (database: NativeDatabase) => void;
  password: string;
  port: number;
  signal: AbortSignal;
}): Promise<Server> => {
  const bin = nativeBinaries();
  if (!bin) {
    throw unavailable(
      "No PostgreSQL to start: Docker doesn’t answer and there’s no local server. Start Docker or install PostgreSQL.",
    );
  }
  const owner = await nativeOwner();
  const home = join(directory, "postgres");
  const dataDirectory = join(home, "data");
  const serverLog = join(home, "server.log");
  const passwordFile = join(home, "password");
  const pgCtl = join(bin, "pg_ctl");
  onNative?.({ dataDirectory, pgCtl });

  mkdirSync(home, { mode: 0o700, recursive: true });
  writeFileSync(passwordFile, password, { mode: 0o600 });
  if (owner.uid !== undefined && owner.gid !== undefined) {
    chownSync(home, owner.uid, owner.gid);
    chownSync(passwordFile, owner.uid, owner.gid);
    openPathTo(directory);
  }

  const options = {
    ...owner,
    cwd: home,
    env: { HOME: home, LC_ALL: "C", PATH: "/usr/bin:/bin" },
  };
  const step = async (command: string, args: string[], abort: AbortSignal) => {
    const result = await execute(command, args, { ...options, signal: abort });
    appendFileSync(logFile, result.stdout + result.stderr);
    throwIfAborted(abort);
    if (result.code !== 0) {
      const log = await execute("tail", ["-n", "15", serverLog], options);
      throw unavailable(
        `${command} failed.`,
        `${result.stderr}\n${log.code === 0 ? log.stdout : ""}`,
      );
    }

    return result;
  };

  await step(
    join(bin, "initdb"),
    [
      "-D",
      dataDirectory,
      "-U",
      USER,
      "--auth=scram-sha-256",
      `--pwfile=${passwordFile}`,
      "--encoding=UTF8",
      `--locale=${process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8"}`,
      "--no-sync",
    ],
    signal,
  );
  rmSync(passwordFile);

  const settings = [
    // Loopback TCP only. A socket's path would hit the length limit on macOS.
    "listen_addresses=127.0.0.1",
    "unix_socket_directories=",
    ...FAST,
  ];
  const start = async (abort: AbortSignal) => {
    await step(
      pgCtl,
      [
        "start",
        "-w",
        "-D",
        dataDirectory,
        "-l",
        serverLog,
        "-o",
        `-p ${port} ${settings.map(setting => `-c ${setting}`).join(" ")}`,
      ],
      abort,
    );
  };
  const halt = async (mode: "fast" | "immediate") => {
    if (!existsSync(join(dataDirectory, "postmaster.pid"))) return;
    const { code, stderr } = await execute(
      pgCtl,
      ["stop", "-w", "-t", "20", "-m", mode, "-D", dataDirectory],
      options,
    );
    if (code !== 0 && existsSync(join(dataDirectory, "postmaster.pid"))) {
      throw unavailable("PostgreSQL did not stop.", stderr);
    }
  };
  const address = ["-h", "127.0.0.1", "-p", String(port)];
  const client = { ...options.env, PGPASSWORD: password };
  const psql = async (sql: string, database?: string) =>
    execute(join(bin, "psql"), [...address, ...psqlArgs(sql, database)], {
      env: client,
      timeout: 60_000,
    });

  await start(signal);
  rowsOf(await psql(`CREATE DATABASE "${DATABASE}"`, "postgres"));

  return {
    destroy: async () => {
      await halt("immediate");
      rmSync(home, { force: true, recursive: true });
    },
    driver: "native",
    dump: async (database, file) =>
      pipeFile(join(bin, "pg_dump"), [...address, ...dumpArgs(database)], {
        env: client,
        output: file,
      }),
    query: async (sql, database) => rowsOf(await psql(sql, database)),
    restore: async (database, file) =>
      pipeFile(
        join(bin, "pg_restore"),
        [...address, ...restoreArgs(database)],
        {
          env: client,
          input: file,
        },
      ),
    start,
    stop: async () => halt("fast"),
    version: rowsOf(await psql("SHOW server_version"))[0][0],
  };
};

const startDocker = async ({
  logFile,
  onContainer,
  password,
  port,
  runId,
  signal,
}: {
  logFile: string;
  onContainer?: (name: string) => void;
  password: string;
  port: number;
  runId: string;
  signal: AbortSignal;
}): Promise<Server> => {
  // The Docker CLI needs the developer's own environment to find its daemon.
  // Only this function sees it, never the generated project.
  const docker = async (args: string[], abort?: AbortSignal) => {
    const result = await execute("docker", args, {
      env: { ...process.env, POSTGRES_PASSWORD: password },
      signal: abort,
    });
    appendFileSync(logFile, result.stderr);
    if (abort) throwIfAborted(abort);

    return result;
  };
  const required = async (args: string[], abort?: AbortSignal) => {
    const result = await docker(args, abort);
    if (result.code !== 0) {
      throw unavailable(`docker ${args[0]} failed.`, result.stderr);
    }

    return result;
  };
  const name = `${WORK_PREFIX}${runId}-postgres-${randomBytes(3).toString("hex")}`;
  onContainer?.(name);

  const ready = async (abort: AbortSignal) => {
    for (;;) {
      throwIfAborted(abort);
      // Over TCP: while the image initializes, it only listens on its socket.
      const inside = await docker([
        "exec",
        name,
        "pg_isready",
        "-h",
        "127.0.0.1",
        "-U",
        USER,
        "-d",
        DATABASE,
      ]);
      if (inside.code === 0 && (await canConnect(port))) return;
      const state = await docker([
        "inspect",
        "--format",
        "{{.State.Status}}",
        name,
      ]);
      if (["dead", "exited"].includes(state.stdout.trim())) {
        const { stderr, stdout } = await docker(["logs", "--tail", "15", name]);
        throw unavailable("The PostgreSQL container stopped.", stdout + stderr);
      }
      await sleep(200);
    }
  };
  const query = async (sql: string, database?: string) =>
    rowsOf(await docker(["exec", name, "psql", ...psqlArgs(sql, database)]));
  const destroy = async () => {
    const { code, stderr } = await docker(["rm", "-f", "-v", name]);
    if (code !== 0 && !/no such container/i.test(stderr)) {
      throw unavailable(`Container ${name} was not removed.`, stderr);
    }
  };

  try {
    if ((await docker(["image", "inspect", IMAGE])).code !== 0) {
      await required(["pull", "--quiet", IMAGE], signal);
    }
    throwIfAborted(signal);
    // Not abortable: the daemon could still create the container after the
    // cleanup looked for it. With the image here, this takes a second.
    await required([
      "run",
      "-d",
      "--name",
      name,
      "--label",
      `${RUN_LABEL}=${runId}`,
      "-p",
      `127.0.0.1:${port}:5432`,
      "-e",
      `POSTGRES_USER=${USER}`,
      // Without a value here, so the password isn't in the process list.
      "-e",
      "POSTGRES_PASSWORD",
      "-e",
      `POSTGRES_DB=${DATABASE}`,
      IMAGE,
      ...FAST.flatMap(setting => ["-c", setting]),
    ]);
    await ready(signal);

    return {
      destroy,
      driver: "docker",
      dump: async (database, file) =>
        pipeFile("docker", ["exec", name, "pg_dump", ...dumpArgs(database)], {
          env: process.env,
          output: file,
        }),
      query,
      restore: async (database, file) =>
        pipeFile(
          "docker",
          ["exec", "-i", name, "pg_restore", ...restoreArgs(database)],
          { env: process.env, input: file },
        ),
      start: async abort => {
        await required(["start", name], abort);
        await ready(abort);
      },
      stop: async () => {
        await required(["stop", "-t", "10", name]);
      },
      version: (await query("SHOW server_version"))[0][0],
    };
  } catch (error) {
    await destroy().catch(() => undefined);
    throw error;
  }
};

/**
 * Starts an empty PostgreSQL that only this run uses, on a loopback port with
 * its own password. `auto` takes Docker when a local daemon answers, otherwise
 * the machine's own PostgreSQL binaries with a data folder in `directory`.
 *
 * `onContainer` and `onNative` are called before anything is created, so a
 * runner that dies in between can still be cleaned up after.
 */
export const startPostgres = async ({
  directory,
  driver,
  logFile,
  onContainer,
  onNative,
  runId,
  signal,
}: {
  directory: string;
  driver: "auto" | PostgresDriver;
  logFile: string;
  onContainer?: (name: string) => void;
  onNative?: (database: NativeDatabase) => void;
  runId: string;
  signal: AbortSignal;
}): Promise<DisposablePostgres> => {
  throwIfAborted(signal);
  const docker = driver === "native" ? "none" : await dockerState();
  if (driver === "docker" && docker !== "local") {
    throw unavailable(
      docker === "remote"
        ? "Docker points at another machine. Verification only uses a local daemon."
        : "Docker doesn’t answer. Start it, or use the native driver.",
    );
  }

  const password = randomBytes(18).toString("hex");
  const port = await freePort();
  const common = { logFile, password, port, signal };
  const server =
    docker === "local"
      ? await startDocker({ ...common, onContainer, runId })
      : await startNative({ ...common, directory, onNative });

  const urlOf = (database: string) =>
    `postgresql://${USER}:${password}@127.0.0.1:${port}/${database}`;

  return { ...server, password, port, url: urlOf(DATABASE), urlOf };
};
