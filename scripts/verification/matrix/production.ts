import type { Profile } from "../profiles.ts";
import type { DisposablePostgres } from "../runtime/postgres.ts";
import type { ManagedProcess } from "../runtime/processes.ts";
import type { Session } from "../session.ts";
import type { Address } from "./client.ts";

import { expectEqual, readSchema } from "../checks.ts";
import { prepareProduction } from "../production.ts";
import { configureProject, inspectImports } from "../project.ts";
import { waitForHealthy, waitForStatus } from "../runtime/health.ts";
import { freePort } from "../runtime/ports.ts";
import { MINUTE } from "../session.ts";
import {
  type Community,
  openCommunity,
  revisitCommunity,
  verifySocket,
} from "./community.ts";

export const DATABASE = "site";

export const localhost = (port: number): string =>
  `http://localhost:${String(port)}`;

/** Compares the database with itself across a restart. */
export const verifyRestart = async (
  session: Session,
  database: DisposablePostgres,
  restart: () => Promise<void>,
  name = DATABASE,
): Promise<void> => {
  const before = await readSchema(database, name);
  await restart();
  expectEqual(
    "unexpected",
    "Restarting changed the schema, the migration journal or the members.",
    await readSchema(database, name),
    before,
  );
  session.check(
    "restart.schema",
    `${String(before.tables)} tables, ${String(before.journal.length)} migrations and ${String(before.users)} members unchanged`,
  );
};

/** Without its database a server says so, and recovers by itself. */
export const verifyOutage = async (
  session: Session,
  database: DisposablePostgres,
  process: ManagedProcess,
  origin: string,
  signal: AbortSignal,
): Promise<void> => {
  await database.stop();
  await waitForStatus({
    httpStatus: 503,
    origin,
    process,
    signal,
    status: "unavailable",
  });
  await database.start(signal);
  await waitForHealthy({ origin, process, signal });
  session.check("production.outage", "503 unavailable, then ok again");
};

export interface ProductionOptions {
  /** One that already ran, for a second project. Started again here. */
  database?: DisposablePostgres;
  profile: Profile;
  project: string;
  /** Runs while the first boot is up. */
  whileRunning?: (site: {
    address: Address;
    community: Community;
    process: ManagedProcess;
    signal: AbortSignal;
  }) => Promise<void>;
}

/**
 * One server, the way the self-hosting guide runs it: build, migrate, `start`.
 * People register and use the plugins, then the server restarts.
 */
export const verifyProduction = async (
  session: Session,
  { database: running, profile, project, whileRunning }: ProductionOptions,
): Promise<void> => {
  const { check, stage } = session;
  const database = await stage(
    `start PostgreSQL${running ? " again" : ""}`,
    4 * MINUTE,
    async signal => {
      await running?.start(signal);

      return running ?? session.startDatabase(signal);
    },
  );
  const port = await freePort();
  const origin = localhost(port);
  const address: Address = { api: origin, web: origin };
  const { secrets } = await configureProject({
    databaseUrl: database.urlOf(DATABASE),
    origin,
    port,
    profile,
    projectRoot: project,
  });
  session.secrets.push(...secrets);
  await prepareProduction(session, {
    database,
    name: DATABASE,
    profile,
    project,
  });

  const boot = async (log: string, signal: AbortSignal) => {
    const started = session.start({
      args: ["run", "start"],
      command: profile.packageManager,
      cwd: project,
      log,
    });
    await waitForHealthy({ origin, process: started, signal });

    return started;
  };

  const { community, server } = await stage(
    "production boot",
    4 * MINUTE,
    async signal => {
      check("production.imports", await inspectImports(project, profile));
      const started = await boot("start-1", signal);
      check("production.ready", "/api/health and /api/health/ready report ok");
      const opened = await openCommunity(session, profile, address, signal);
      await verifySocket(session, profile, opened);
      await whileRunning?.({
        address,
        community: opened,
        process: started,
        signal,
      });

      return { community: opened, server: started };
    },
  );

  await stage("production restart", 3 * MINUTE, async signal => {
    let restarted = server;
    await verifyRestart(session, database, async () => {
      await server.stop();
      restarted = await boot("start-2", signal);
    });
    await revisitCommunity(session, community, address, signal);

    await verifyOutage(session, database, restarted, origin, signal);
    await restarted.stop();
  });
};
