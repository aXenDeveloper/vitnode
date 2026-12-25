import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Session } from "../session.ts";

import { VerificationError } from "../errors.ts";
import { freePort } from "../runtime/ports.ts";
import { poll } from "./client.ts";
import { dockerEnvironment } from "./docker.ts";

export interface Redis {
  /** Runs one command and returns what `redis-cli` prints. */
  ask: (args: string[], signal: AbortSignal) => Promise<string>;
  password: string;
  start: (signal: AbortSignal) => Promise<void>;
  stop: () => Promise<void>;
  url: string;
  version: string;
}

/** The image the generated Compose files use. */
const IMAGE = "redis:8.12-alpine";

/**
 * A real Redis for this run only, with a password and nothing on disk: the
 * installed `redis-server`, or its image where only Docker is available.
 */
export const startRedis = async (
  session: Session,
  signal: AbortSignal,
): Promise<Redis> => {
  const answers = async (command: string, args: string[]) => {
    const { code, output } = await session.run({
      args,
      command,
      cwd: session.work,
      env: dockerEnvironment(),
      log: "redis-setup",
      runDirectory: session.env.TMPDIR,
      signal,
    });

    return code === 0 ? output.trim() : null;
  };
  const installed = await answers("redis-server", ["--version"]);
  if (
    installed === null &&
    (await answers("docker", ["pull", "-q", IMAGE])) === null
  ) {
    throw new VerificationError(
      "prerequisite-missing",
      "Neither redis-server nor its Docker image is available, so nothing ran against a Redis.",
      ["apt-get install redis-server, brew install redis, or start Docker"],
    );
  }

  const directory = join(session.work, "redis");
  const config = join(directory, "redis.conf");
  const password = randomBytes(24).toString("hex");
  session.secrets.push(password);
  const port = await freePort();
  await mkdir(directory);
  // A file, because a password among the arguments is visible to every user.
  // The run's folder is private; in the container, Redis is another user.
  await writeFile(
    config,
    [
      ...(installed === null
        ? ["bind 0.0.0.0"]
        : ["bind 127.0.0.1", `port ${String(port)}`, `dir ${directory}`]),
      `requirepass ${password}`,
      'save ""',
      "appendonly no",
      "",
    ].join("\n"),
  );
  let starts = 0;
  // A new name each time: Docker removes a stopped container in the background.
  const container = () =>
    `vitnode-verify-redis-${session.runId.toLowerCase()}-${String(starts)}`;
  const server = () =>
    installed === null
      ? {
          args: [
            ...["run", "--rm", "--name", container()],
            ...["--label", `vitnode.verification.run=${session.runId}`],
            ...["-p", `127.0.0.1:${String(port)}:6379`],
            ...["-v", `${config}:/redis.conf:ro`],
            ...[IMAGE, "redis-server", "/redis.conf"],
          ],
          command: "docker",
        }
      : { args: [config], command: "redis-server" };
  const cli = (args: string[]) =>
    installed === null
      ? {
          args: [
            ...["exec", "-e", "REDISCLI_AUTH", container(), "redis-cli"],
            ...args,
          ],
          command: "docker",
        }
      : {
          args: ["-h", "127.0.0.1", "-p", String(port), ...args],
          command: "redis-cli",
        };
  let running: ReturnType<Session["start"]> | undefined;

  const redis: Redis = {
    ask: async (args, abort) =>
      (
        await session.run({
          ...cli(args),
          cwd: directory,
          env: { ...dockerEnvironment(), REDISCLI_AUTH: password },
          log: "redis-cli",
          runDirectory: session.env.TMPDIR,
          signal: abort,
        })
      ).output.trim(),
    password,
    start: async abort => {
      starts += 1;
      running = session.start({
        ...server(),
        cwd: directory,
        env: dockerEnvironment(),
        log: "redis",
      });
      await poll(
        { signal: abort, what: "PONG from Redis" },
        async () => redis.ask(["PING"], abort),
        answer => answer === "PONG",
      );
    },
    stop: async () => {
      await running?.stop();
    },
    url: `redis://127.0.0.1:${String(port)}`,
    version: installed ?? IMAGE,
  };
  await redis.start(signal);

  return redis;
};
