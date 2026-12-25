import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { Session } from "../session.ts";
import type { Address } from "./client.ts";

import { VerificationError } from "../errors.ts";
import { createProject } from "../install.ts";
import { prepareProduction } from "../production.ts";
import { profileOf } from "../profiles.ts";
import {
  configureProject,
  fillEnvironment,
  inspectImports,
  inspectRegistrationPage,
} from "../project.ts";
import { waitForHealthy } from "../runtime/health.ts";
import { freePort } from "../runtime/ports.ts";
import { MINUTE } from "../session.ts";
import { openCommunity, revisitCommunity, verifySocket } from "./community.ts";
import {
  DATABASE,
  localhost,
  verifyOutage,
  verifyRestart,
} from "./production.ts";
import { verifyRefusals } from "./shapes.ts";

interface WorkerConfig {
  assets?: { directory?: string };
  compatibility_flags?: string[];
  durable_objects?: { bindings?: { class_name: string; name: string }[] };
  main?: string;
  migrations?: { new_sqlite_classes?: string[] }[];
  name?: string;
}

/** Reads the configuration the build wrote for Wrangler. */
const inspectWorker = async (project: string): Promise<string> => {
  const output = join(project, ".output/server");
  const config = JSON.parse(
    await readFile(join(output, "wrangler.json"), "utf8"),
  ) as WorkerConfig;
  const deploy = JSON.parse(
    await readFile(join(project, ".wrangler/deploy/config.json"), "utf8"),
  ) as { configPath?: string };
  const hub = "VitNodeRealtimeHub";
  const entry = join(output, config.main ?? "missing");
  const problems = [
    [config.name === "my-vitnode", `the name is ${config.name ?? "not set"}`],
    [existsSync(entry), "the entry does not exist"],
    [
      existsSync(entry) && (await readFile(entry, "utf8")).includes(hub),
      `the entry does not export ${hub}`,
    ],
    [
      config.assets?.directory !== undefined &&
        existsSync(join(output, config.assets.directory)),
      "there are no static assets",
    ],
    [
      config.durable_objects?.bindings?.some(
        ({ class_name, name }) =>
          class_name === hub && name === "VITNODE_REALTIME",
      ),
      "the realtime hub is not bound",
    ],
    [
      config.migrations?.some(step => step.new_sqlite_classes?.includes(hub)),
      "the realtime hub has no storage migration",
    ],
    [
      config.compatibility_flags?.includes("nodejs_compat"),
      "nodejs_compat is off",
    ],
    [
      deploy.configPath !== undefined &&
        join(project, ".wrangler/deploy", deploy.configPath) ===
          join(output, "wrangler.json"),
      "Wrangler is not pointed at the build",
    ],
  ].flatMap(([passed, problem]) => (passed === true ? [] : [String(problem)]));
  if (problems.length > 0) {
    throw new VerificationError(
      "build-failed",
      "The build is not a Worker Wrangler can run.",
      problems,
    );
  }

  return `${config.name ?? ""}: entry ${config.main ?? ""}, static assets, ${hub} bound with storage`;
};

/** Wrangler otherwise reports usage and asks Cloudflare and npm for news. */
const OFFLINE = {
  CLOUDFLARE_CF_FETCH_ENABLED: "false",
  WRANGLER_HIDE_BANNER: "true",
  WRANGLER_SEND_METRICS: "false",
};

/**
 * The Worker, built and run in workerd on this machine. Wrangler never signs
 * in: its home folder is the run's own and no token is passed to it.
 */
export const verifyWorker = async (session: Session): Promise<void> => {
  const profile = profileOf("worker");
  const { check, skip, stage } = session;
  await verifyRefusals(session);
  const project = await createProject(session, profile);
  const database = await stage(
    "start PostgreSQL",
    4 * MINUTE,
    session.startDatabase,
  );
  const port = await freePort();
  const origin = localhost(port);
  const address: Address = { api: origin, web: origin };
  const databaseUrl = database.urlOf(DATABASE);
  const { secrets } = await configureProject({
    databaseUrl,
    origin,
    port,
    profile,
    projectRoot: project,
  });
  session.secrets.push(...secrets);
  await fillEnvironment({
    target: join(project, ".dev.vars"),
    template: join(project, ".dev.vars.example"),
    values: {
      CRON_SECRET: secrets[0],
      POSTGRES_URL: databaseUrl,
      VITNODE_WEB_URL: origin,
    },
  });
  await prepareProduction(session, {
    database,
    name: DATABASE,
    profile,
    project,
  });
  await stage("inspect the Worker", MINUTE, async () => {
    check("worker.imports", await inspectImports(project, profile));
    check("worker.output", await inspectWorker(project));
  });
  await stage("find workerd", MINUTE, async signal => {
    const { code, output } = await session.run({
      args: ["--version"],
      command: join(project, "node_modules/.bin/workerd"),
      cwd: project,
      log: "workerd",
      signal,
    });
    if (code !== 0) {
      throw new VerificationError(
        "prerequisite-missing",
        "Build only: the Worker was built and inspected, but workerd does not run on this machine.",
        output.trim().split("\n").slice(-5),
      );
    }
    check("worker.runtime", output.trim());
  });

  const boot = async (log: string, signal: AbortSignal) => {
    const inspector = String(await freePort());
    const started = session.start({
      args: [
        ...["run", "preview", "--port", String(port)],
        ...["--inspector-port", inspector],
      ],
      command: profile.packageManager,
      cwd: project,
      env: OFFLINE,
      log,
    });
    await waitForHealthy({ origin, process: started, signal });

    return started;
  };
  const { community, worker } = await stage(
    "local preview in workerd",
    4 * MINUTE,
    async signal => {
      const started = await boot("preview-1", signal);
      check("worker.ready", "/api/health and /api/health/ready report ok");
      check(
        "worker.registration",
        await inspectRegistrationPage(origin, signal),
      );
      const opened = await openCommunity(session, profile, address, signal);
      await verifySocket(session, profile, opened);

      return { community: opened, worker: started };
    },
  );
  await stage("preview restart", 3 * MINUTE, async signal => {
    let restarted = worker;
    await verifyRestart(session, database, async () => {
      await worker.stop();
      restarted = await boot("preview-2", signal);
    });
    await revisitCommunity(session, community, address, signal);
    await verifyOutage(session, database, restarted, origin, signal);
  });
  skip(
    "worker.cloudflare",
    "run locally in workerd only: CPU and memory limits, Hyperdrive, TLS to the database and the upload to Cloudflare are not covered",
  );
};
