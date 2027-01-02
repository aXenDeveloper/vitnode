import { spawn, spawnSync } from "node:child_process";
import { createWriteStream } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

/** Host paths an agent must not see: this repository and every other run. */
const HIDDEN = (process.env.BENCH_HIDDEN ?? "/home/user:/srv/bench").split(":");

const shellQuote = text => `'${String(text).replaceAll("'", `'\\''`)}'`;

/**
 * Wraps a command so it runs in its own mount and process namespace, with the
 * run's folder at `/work` and its app in `/work/app`. Returns `spawn` arguments.
 */
export const inSandbox = ({ command, env = {}, run }) => {
  const variables = {
    ANTHROPIC_BASE_URL: process.env.ANTHROPIC_BASE_URL ?? "",
    CLAUDE_CONFIG_DIR: "/work/home/.claude",
    HOME: "/work/home",
    HTTPS_PROXY: process.env.HTTPS_PROXY ?? "",
    LANG: "C.UTF-8",
    NODE_EXTRA_CA_CERTS: process.env.NODE_EXTRA_CA_CERTS ?? "",
    NO_PROXY: process.env.NO_PROXY ?? "localhost,127.0.0.1",
    PATH: process.env.PATH,
    PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH ?? "",
    ...env,
  };
  const script = [
    "set -e",
    "mkdir -p /work",
    `mount --bind ${shellQuote(run)} /work`,
    ...HIDDEN.map(path => `mount -t tmpfs tmpfs ${shellQuote(path)}`),
    "cd /work/app",
    `exec env -i ${Object.entries(variables)
      .filter(([, value]) => value !== "")
      .map(([name, value]) => shellQuote(`${name}=${value}`))
      .join(" ")} ${command.map(shellQuote).join(" ")}`,
  ].join("\n");

  return [
    "unshare",
    [
      "--mount",
      "--pid",
      "--fork",
      "--mount-proc",
      "--kill-child",
      "bash",
      "-c",
      script,
    ],
  ];
};

const assertFreePort = port => {
  const listening = spawnSync("ss", ["-Hltn", `sport = :${port}`], {
    encoding: "utf8",
  });
  if (listening.stdout?.trim()) {
    throw new Error(`Port ${port} is in use. Stop what runs there first.`);
  }
};

/** Runs the app's own `start.sh`. `ready` tells whether `/` answered in time. */
export const startApp = ({ databaseUrl, port, run, timeoutMs = 180_000 }) => {
  // Another run's app on the same port would be measured as this one.
  assertFreePort(port);
  const child = spawn(
    ...inSandbox({
      command: ["bash", "./start.sh"],
      env: { DATABASE_URL: databaseUrl, PORT: String(port) },
      run,
    }),
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  const log = createWriteStream(join(run, "logs", "server.log"), {
    flags: "a",
  });
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  const state = { child, exited: false };
  child.on("close", () => {
    state.exited = true;
  });

  state.ready = (async () => {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        const response = await fetch(`http://localhost:${port}/`, {
          signal: AbortSignal.timeout(30_000),
        });
        if (response.status < 500) return true;
      } catch {
        // Not listening yet.
      }
      await sleep(1000);
    }

    return false;
  })();

  return state;
};

export const stopApp = async ({ child, exited }) => {
  if (!exited) child.kill("SIGKILL");
  await sleep(1000);
};
