import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Session } from "../session.ts";
import type { Address } from "./client.ts";

import { expectEqual } from "../checks.ts";
import { VerificationError } from "../errors.ts";
import { createProject } from "../install.ts";
import { vitnode } from "../production.ts";
import { profileOf } from "../profiles.ts";
import { inspectRegistrationPage, listMigrations } from "../project.ts";
import { waitForHealthy } from "../runtime/health.ts";
import { freePort } from "../runtime/ports.ts";
import { MINUTE } from "../session.ts";
import { poll } from "./client.ts";
import { openCommunity, revisitCommunity, verifySocket } from "./community.ts";
import { localhost } from "./production.ts";

/** Compose and Docker need the developer's own context, unlike the project. */
export const dockerEnvironment = (): Record<string, string> =>
  Object.fromEntries(
    Object.entries(process.env).flatMap(([name, value]) =>
      value !== undefined && (name === "HOME" || name.startsWith("DOCKER_"))
        ? [[name, value]]
        : [],
    ),
  );

interface Service {
  ExitCode: number;
  Health: string;
  Service: string;
  State: string;
}

/** Every image the generated files start from, read from the files. */
const baseImages = async (project: string): Promise<string[]> => {
  const dockerfile = await readFile(join(project, "Dockerfile"), "utf8");
  const compose = await readFile(
    join(project, "docker-compose.prod.yml"),
    "utf8",
  );
  const stages = new Set(
    [...dockerfile.matchAll(/^FROM \S+ AS (\S+)/gm)].map(([, name]) => name),
  );

  return [
    ...new Set(
      [
        // The build needs its frontend as much as any image.
        ...dockerfile.matchAll(/^# syntax=(\S+)/gm),
        ...dockerfile.matchAll(/^FROM (\S+)/gm),
        ...dockerfile.matchAll(/--from=(\S+)/g),
        ...compose.matchAll(/^ {4}image: (\S+:\S+)$/gm),
      ].map(([, image]) => image),
    ),
  ].filter(image => !stages.has(image));
};

/**
 * The generated production image and Compose stack, started with the command
 * from the guide. Two things are added from outside the project: the registry
 * the candidate comes from, and names that no other stack has.
 */
export const verifyDocker = async (session: Session): Promise<void> => {
  const profile = profileOf("docker");
  const { check, skip, stage } = session;
  let project = session.work;
  const docker = async (
    args: string[],
    signal: AbortSignal,
    { log = "docker", tolerant = false } = {},
  ) =>
    session.run({
      args,
      command: "docker",
      cwd: project,
      env: dockerEnvironment(),
      log,
      ...(tolerant ? {} : { reason: "command-failed" as const }),
      runDirectory: session.env.TMPDIR,
      signal,
    });
  const blocked = (message: string, output: string) =>
    new VerificationError(
      "prerequisite-missing",
      message,
      output.trim().split("\n").slice(-6),
    );

  await stage("find Docker", MINUTE, async signal => {
    for (const args of [
      ["info", "--format", "{{.ServerVersion}}"],
      ["compose", "version", "--short"],
    ]) {
      const { code, output } = await docker(args, signal, { tolerant: true });
      if (code !== 0) {
        throw blocked("Docker with Compose is not running here.", output);
      }
      check(`docker.${args[0]}`, output.trim());
    }
  });
  project = await createProject(session, profile);

  await stage("pull base images", 10 * MINUTE, async signal => {
    const images = await baseImages(project);
    for (const image of images) {
      const { code, output } = await docker(["pull", "-q", image], signal, {
        tolerant: true,
      });
      if (code !== 0) throw blocked(`${image} cannot be pulled.`, output);
    }
    check("docker.images", images.join(", "));
  });

  const name = `vitnode-verify-${session.runId.toLowerCase()}`;
  const port = await freePort();
  const origin = localhost(port);
  const address: Address = { api: origin, web: origin };
  const secret = () => {
    const value = randomBytes(24).toString("hex");
    session.secrets.push(value);

    return value;
  };
  await stage("prepare the stack", 2 * MINUTE, async signal => {
    // The guide: commit the migrations, or the container's are lost.
    await vitnode(session, {
      args: ["db", "generate", "--name", "init"],
      databaseUrl: "postgresql://unused:unused@127.0.0.1:1/unused",
      log: "production",
      profile,
      project,
      signal,
    });
    await writeFile(
      join(project, ".env.production"),
      [
        `POSTGRES_PASSWORD=${secret()}`,
        `REDIS_PASSWORD=${secret()}`,
        `VITNODE_WEB_URL=${origin}`,
        `CRON_SECRET=${secret()}`,
        `VITNODE_TRUSTED_PROXY_HOPS=0`,
        `APP_PORT=${String(port)}`,
        "",
      ].join("\n"),
      { mode: 0o600 },
    );
    // The lockfile names this registry too, on the host's own loopback.
    await writeFile(
      join(project, ".npmrc"),
      `registry=${session.registry.url}/\n`,
    );
    await writeFile(
      join(session.work, "compose.verify.yml"),
      `services:
  migrate:
    build:
      network: host
  app:
    image: ${name}-app
    build:
      network: host
`,
    );
  });

  const compose = async (
    args: string[],
    signal: AbortSignal,
    options?: Parameters<typeof docker>[2],
  ) =>
    docker(
      [
        ...["compose", "-p", name],
        ...["-f", "docker-compose.prod.yml"],
        ...["-f", join(session.work, "compose.verify.yml")],
        ...["--env-file", ".env.production", ...args],
      ],
      signal,
      options,
    );
  session.onTeardown("Compose stack", async () => {
    const signal = AbortSignal.timeout(2 * MINUTE);
    await compose(
      ["down", "--volumes", "--remove-orphans", "--rmi", "local"],
      signal,
    );
    await docker(["image", "rm", "-f", `${name}-app`], signal);
  });

  const services = async (signal: AbortSignal): Promise<Service[]> => {
    const { output } = await compose(["ps", "-a", "--format", "json"], signal, {
      log: "compose-ps",
    });

    return output
      .split("\n")
      .filter(line => line.startsWith("{"))
      .map(line => JSON.parse(line) as Service);
  };
  const database = async (sql: string, signal: AbortSignal) =>
    (
      await compose(
        [
          ...["exec", "-T", "database", "psql", "-U", "vitnode"],
          ...["-d", "vitnode", "-Atc", sql],
        ],
        signal,
      )
    ).output.trim();
  /** The guide's one command, then what it says to look for. */
  const up = async (signal: AbortSignal) => {
    const { code, output } = await compose(["up", "-d", "--build"], signal, {
      log: "compose-up",
      tolerant: true,
    });
    if (code !== 0) {
      const { output: logs } = await compose(["logs", "migrate"], signal, {
        tolerant: true,
      });
      throw new VerificationError(
        "build-failed",
        "docker compose up did not build and start the stack.",
        [...output.split("\n").slice(-25), ...logs.split("\n").slice(-15)],
      );
    }
    const state = await poll(
      { signal, timeoutMs: 2 * MINUTE, what: "A healthy stack" },
      async () => services(signal),
      list =>
        list.some(
          ({ ExitCode, Service, State }) =>
            Service === "migrate" && State === "exited" && ExitCode === 0,
        ) &&
        list.some(
          ({ Health, Service }) => Service === "app" && Health === "healthy",
        ),
    );
    await waitForHealthy({
      origin,
      process: {
        exited: new Promise(() => undefined),
        hasExited: () => false,
        tail: () => "",
      },
      signal,
    });

    return state;
  };
  /** Members and applied migrations, which a new deploy must not change. */
  const facts = async (signal: AbortSignal) => ({
    members: await database("select count(*) from core_users", signal),
    migrations: await database(
      "select string_agg(name, ',' order by id) from drizzle.__drizzle_migrations",
      signal,
    ),
  });

  await stage("build and start the stack", 12 * MINUTE, async signal => {
    const state = await up(signal);
    check(
      "docker.stack",
      state
        .map(({ Health, Service, State }) => `${Service} ${Health || State}`)
        .join(", "),
    );
    check(
      "production.ready",
      "both health probes report ok, with the stack's Redis",
    );
    check(
      "production.registration",
      await inspectRegistrationPage(origin, signal),
    );
  });
  await stage("inspect the image", MINUTE, async signal => {
    const image = `${name}-app`;
    const { output: user } = await docker(
      ["image", "inspect", "--format", "{{.Config.User}} {{.Size}}", image],
      signal,
    );
    const { output: leaked } = await docker(
      [
        ...["run", "--rm", "--network", "none", "--entrypoint", "sh", image],
        ...[
          "-c",
          "ls -d /app/.env* /app/.npmrc /app/node_modules 2>/dev/null; true",
        ],
      ],
      signal,
    );
    const [account, size] = user.trim().split(" ");
    if (account !== profile.runtime || leaked.trim() !== "") {
      throw new VerificationError(
        "unexpected",
        "The production image holds too much or runs as the wrong user.",
        [`user ${account}`, ...leaked.trim().split("\n")],
      );
    }
    check(
      "docker.image",
      `runs as ${account}, ${String(Math.round(Number(size) / 1e6))} MB, no .env file or node_modules in /app`,
    );
  });

  const { before, community } = await stage(
    "register",
    2 * MINUTE,
    async signal => {
      const opened = await openCommunity(session, profile, address, signal);
      await verifySocket(session, profile, opened);

      return { before: await facts(signal), community: opened };
    },
  );
  await stage("deploy again", 6 * MINUTE, async signal => {
    await compose(["down"], signal);
    await up(signal);
    const after = await facts(signal);
    expectEqual(
      "unexpected",
      "Deploying the same version again changed the data.",
      after,
      before,
    );
    expectEqual(
      "unexpected",
      "The stack applied other migrations than the committed one.",
      after,
      {
        members: "2",
        migrations: (await listMigrations(project, profile)).join(","),
      },
    );
    check(
      "docker.redeploy",
      `new containers on the same volumes: ${after.members} members, ${after.migrations}`,
    );
    await revisitCommunity(session, community, address, signal);
  });
  skip("docker.proxy", "no reverse proxy or TLS in front of the stack");
};
