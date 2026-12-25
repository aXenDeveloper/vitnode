import { join } from "node:path";

import type { Session } from "../session.ts";
import type { Address } from "./client.ts";

import { VerificationError } from "../errors.ts";
import { createProject } from "../install.ts";
import { prepareProduction } from "../production.ts";
import { profileOf } from "../profiles.ts";
import { configureProject } from "../project.ts";
import { waitForHealthy, waitForStatus } from "../runtime/health.ts";
import { freePort } from "../runtime/ports.ts";
import { MINUTE } from "../session.ts";
import {
  openCommunity,
  revisitCommunity,
  verifyLiveReply,
} from "./community.ts";
import { DATABASE, localhost, verifyRestart } from "./production.ts";
import { startRedis } from "./redis-server.ts";

/**
 * Two servers of one site, as behind a load balancer: Redis is what makes them
 * one site, and losing it must degrade the site without taking it down.
 */
export const verifyRedis = async (session: Session): Promise<void> => {
  const profile = profileOf("redis");
  const { check, stage } = session;
  const redis = await stage("start Redis", 3 * MINUTE, async signal => {
    const started = await startRedis(session, signal);
    check("redis.version", started.version);

    return started;
  });
  const project = await createProject(session, profile);
  const database = await stage(
    "start PostgreSQL",
    4 * MINUTE,
    session.startDatabase,
  );
  const [port, otherPort] = [await freePort(), await freePort()];
  const origin = localhost(port);
  const { secrets } = await configureProject({
    databaseUrl: database.urlOf(DATABASE),
    origin,
    port,
    profile,
    projectRoot: project,
    redis,
  });
  session.secrets.push(...secrets);
  await prepareProduction(session, {
    database,
    name: DATABASE,
    profile,
    project,
  });

  // Both are the public site: its address is the one of the first.
  const first: Address = { api: origin, web: origin };
  const second: Address = { api: localhost(otherPort), web: origin };
  const boot = async (log: string, signal: AbortSignal) => {
    const app = join(project, profile.appDirectory);
    const servers = [port, otherPort].map((each, index) =>
      session.start({
        args: ["run", "start", "--port", String(each)],
        command: profile.packageManager,
        cwd: app,
        log: `${log}-${String(index + 1)}`,
        // The other server works in the same folder, and stopping one must not
        // stop both.
        runDirectory: session.env.TMPDIR,
      }),
    );
    for (const [index, server] of servers.entries()) {
      await waitForHealthy({
        origin: [first, second][index].api,
        process: server,
        signal,
      });
    }

    return servers;
  };

  const { community, servers } = await stage(
    "production boot",
    4 * MINUTE,
    async signal => {
      const started = await boot("start-1", signal);
      // `degraded` would also be a 200 and is not accepted.
      check("production.ready", "two servers report ok with Redis configured");
      const opened = await openCommunity(session, profile, first, signal);
      const clients = await redis.ask(["CLIENT", "LIST"], signal);
      const keys = (await redis.ask(["--scan"], signal)).split("\n");
      const own = keys.filter(key => key.includes("vitnode"));
      if (own.length === 0) {
        throw new VerificationError(
          "unexpected",
          "Redis is configured but VitNode stored nothing in it.",
          keys.slice(0, 20),
        );
      }
      check(
        "redis.used",
        `${String(own.length)} VitNode keys, ${String(clients.split("\n").length - 1)} connections`,
      );
      await verifyLiveReply(session, opened, second, first, signal);

      return { community: opened, servers: started };
    },
  );

  await stage("Redis outage", 2 * MINUTE, async signal => {
    await redis.stop();
    for (const [index, { api }] of [first, second].entries()) {
      await waitForStatus({
        httpStatus: 200,
        origin: api,
        process: servers[index],
        signal,
        status: "degraded",
      });
    }
    check("redis.outage", "200 degraded on both servers");
    await revisitCommunity(session, community, first, signal, "redis.without");
    await redis.start(signal);
    for (const [index, { api }] of [first, second].entries()) {
      await waitForHealthy({ origin: api, process: servers[index], signal });
    }
    await verifyLiveReply(session, community, first, second, signal);
    check("redis.recovery", "ok again, and live messages cross servers again");
  });

  await stage("production restart", 3 * MINUTE, async signal => {
    await verifyRestart(session, database, async () => {
      await Promise.all(servers.map(async server => server.stop()));
      await boot("start-2", signal);
    });
    await revisitCommunity(session, community, second, signal);
  });
};
