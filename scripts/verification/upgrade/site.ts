import { randomBytes } from "node:crypto";
import { cp, mkdir, readdir, symlink } from "node:fs/promises";
import { join } from "node:path";

import type { DisposablePostgres } from "../runtime/postgres.ts";
import type { ManagedProcess } from "../runtime/processes.ts";
import type { Session } from "../session.ts";
import type { BlockedProxy } from "../sites/blocked-proxy.ts";
import type { MailSink } from "../sites/mail-sink.ts";

import { configureProject } from "../project.ts";
import { waitForHealthy } from "../runtime/health.ts";
import { freePort } from "../runtime/ports.ts";
import { startBlockedProxy } from "../sites/blocked-proxy.ts";
import { startMailSink } from "../sites/mail-sink.ts";
import { PROFILE } from "./customer.ts";

/** The customer's database, from the first install to the end. */
export const DATABASE = "customer";
/** The same database as it was in the moment of the backup. */
export const BEFORE = "before_upgrade";

/** Folders a running site writes to. The rest of the app is only read. */
export const DATA_FOLDERS = ["public", "storage"];

/** What stays the same for one customer, whatever version they run. */
export interface Hosting {
  cronSecret: string;
  database: DisposablePostgres;
  mail: MailSink;
  /** Where the customer's visitors go, before and after the upgrade. */
  port: number;
  proxy: BlockedProxy;
}

export interface Site {
  origin: string;
  process: ManagedProcess;
}

export const originOf = (port: number): string =>
  `http://localhost:${String(port)}`;

export const openHosting = async (
  session: Session,
  signal: AbortSignal,
): Promise<Hosting> => {
  const database = await session.startDatabase(signal);
  const mail = await startMailSink();
  session.onTeardown("mail", mail.close);
  const proxy = await startBlockedProxy();
  session.onTeardown("proxy", proxy.close);
  const cronSecret = randomBytes(32).toString("hex");
  session.secrets.push(cronSecret);

  return { cronSecret, database, mail, port: await freePort(), proxy };
};

/** What the hosting adds to the variables of the setup guide. */
const servicesOf = ({ cronSecret, mail, proxy }: Hosting, owner: string) => ({
  HTTPS_PROXY: proxy.url,
  HTTP_PROXY: proxy.url,
  NODE_MAILER_FROM: "hello@site.test",
  NODE_MAILER_HOST: "127.0.0.1",
  NODE_MAILER_PASSWORD: "unused",
  NODE_MAILER_PORT: String(mail.port),
  NODE_MAILER_USER: owner,
  NO_PROXY: "localhost,127.0.0.1",
  VITNODE_EMAIL_QUEUE_KEY: cronSecret,
  VITNODE_TRUSTED_PROXY_HOPS: "1",
});

/** The customer's `.env`. The upgrade never writes it again. */
export const writeEnvironment = async (
  session: Session,
  hosting: Hosting,
  { database, project }: { database: string; project: string },
): Promise<void> => {
  const { cronSecret, port } = hosting;
  const { secrets } = await configureProject({
    cronSecret,
    databaseUrl: hosting.database.urlOf(database),
    extra: servicesOf(hosting, database),
    origin: originOf(port),
    port,
    profile: PROFILE,
    projectRoot: project,
  });
  session.secrets.push(...secrets);
};

/** Starts the built app with the `.env` next to it, or with `env`. */
export const startSite = async (
  session: Session,
  {
    app,
    env,
    log,
    port,
    signal,
  }: {
    app: string;
    env?: Record<string, string>;
    log: string;
    port: number;
    signal: AbortSignal;
  },
): Promise<Site> => {
  const origin = originOf(port);
  const process = session.start({
    args: [join(app, "node_modules/.bin/vitnode"), "start"],
    command: "node",
    cwd: app,
    ...(env === undefined ? {} : { env }),
    log,
  });
  await waitForHealthy({ origin, process, signal });

  return { origin, process };
};

/**
 * A disposable copy of a built app: its own uploads and, when started, its own
 * database and port. Everything it only reads is linked. Whatever a control
 * breaks in here, the customer's site keeps.
 */
export const copySite = async (
  session: Session,
  {
    app,
    data = app,
    name,
  }: {
    app: string;
    /** Where the uploads come from, when not from the app itself. */
    data?: string;
    name: string;
  },
): Promise<string> => {
  const copy = join(session.work, "copies", name);
  await mkdir(copy, { recursive: true });
  // `migrations` too: some controls edit or remove one.
  const own = new Set([...DATA_FOLDERS, "migrations"]);
  for (const entry of await readdir(app)) {
    if (entry.startsWith(".env") || own.has(entry)) continue;
    await symlink(join(app, entry), join(copy, entry));
  }
  await cp(join(app, "migrations"), join(copy, "migrations"), {
    recursive: true,
  });
  const folders = await readdir(data);
  for (const folder of DATA_FOLDERS.filter(entry => folders.includes(entry))) {
    await cp(join(data, folder), join(copy, folder), { recursive: true });
  }

  return copy;
};

/** Copies a database while nothing is connected to it. */
export const cloneDatabase = async (
  { database }: Hosting,
  from: string,
  to: string,
): Promise<void> => {
  await database.query(`CREATE DATABASE "${to}" TEMPLATE "${from}"`);
};

export const startCopy = async (
  session: Session,
  hosting: Hosting,
  {
    app,
    database,
    signal,
  }: { app: string; database: string; signal: AbortSignal },
): Promise<Site> => {
  const port = await freePort();

  return startSite(session, {
    app,
    env: {
      ...servicesOf(hosting, database),
      CRON_SECRET: hosting.cronSecret,
      PORT: String(port),
      POSTGRES_URL: hosting.database.urlOf(database),
      VITNODE_WEB_URL: originOf(port),
    },
    log: `site-${database}`,
    port,
    signal,
  });
};
