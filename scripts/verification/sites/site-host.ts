import type { IncomingMessage } from "node:http";

import { randomBytes } from "node:crypto";
import { mkdir, readdir, symlink } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";

import type { Profile } from "../profiles.ts";
import type { DisposablePostgres } from "../runtime/postgres.ts";
import type { ManagedProcess } from "../runtime/processes.ts";
import type { Session } from "../session.ts";

import { configureProject } from "../project.ts";
import { waitForHealthy } from "../runtime/health.ts";
import { freePort } from "../runtime/ports.ts";
import { type BlockedProxy, startBlockedProxy } from "./blocked-proxy.ts";
import { type MailSink, startMailSink } from "./mail-sink.ts";

const BOOT_MS = 90_000;

/** One running copy of the built app with a database and uploads of its own. */
interface Site {
  cronSecret: string;
  database: string;
  id: string;
  origin: string;
  process: ManagedProcess;
  restart: () => Promise<void>;
  stop: () => Promise<void>;
}

export interface SiteHost {
  /** Hosts the sites tried to reach, all refused. */
  blocked: () => string[];
  close: () => Promise<void>;
  /** How many sites were handed out. */
  served: () => number;
  token: string;
  url: string;
}

export type SiteSource =
  | {
      /** The built app. Never written to: sites link to it. */
      appRoot: string;
      kind: "production";
      /** A migrated database without members. */
      template: string;
    }
  /** `vitnode dev`, one site at a time, preparing an empty database itself. */
  | { kind: "dev"; profile: Profile; project: string };

const readBody = async (request: IncomingMessage): Promise<string> => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);

  return Buffer.concat(chunks).toString("utf8");
};

/**
 * Gives every journey a site nobody used before: a clone of a migrated, empty
 * database, a folder for uploads and a production server, ready in about two
 * seconds. The browser tests ask for one over a loopback endpoint and never
 * see a credential, and this process stays the only one that has to clean up.
 */
export const startSiteHost = async ({
  boot: source,
  database,
  session,
  spare,
}: {
  boot: SiteSource;
  database: DisposablePostgres;
  session: Session;
  /** Sites to have ready before they are asked for. */
  spare: number;
}): Promise<SiteHost> => {
  const mail: MailSink = await startMailSink();
  const proxy: BlockedProxy = await startBlockedProxy();
  const sites = new Map<string, Site>();
  const token = randomBytes(24).toString("hex");
  session.secrets.push(token);
  let created = 0;
  let served = 0;
  // PostgreSQL copies a template for one session at a time.
  let cloning: Promise<unknown> = Promise.resolve();
  const createDatabase = async (name: string): Promise<void> => {
    const from =
      source.kind === "production" ? ` TEMPLATE "${source.template}"` : "";
    const next = cloning.then(async () =>
      database.query(`CREATE DATABASE "${name}"${from}`),
    );
    cloning = next.catch(() => undefined);
    await next;
  };

  const removals: Promise<void>[] = [];

  const createSite = async (): Promise<Site> => {
    // Dev sites share one project folder. Stopping a site stops everything that
    // runs there, the next site included.
    if (source.kind === "dev") await Promise.all(removals);
    created += 1;
    const id = `${source.kind === "dev" ? "dev" : "site"}${String(created)}`;
    const cronSecret = randomBytes(32).toString("hex");
    session.secrets.push(cronSecret);
    await createDatabase(id);
    let directory = "";
    if (source.kind === "dev") {
      directory = source.project;
    } else {
      // Uploads go to `public/` below the working directory, so a site needs
      // its own. Everything else is the build, linked and never copied.
      const { appRoot } = source;
      directory = join(session.work, "sites", id);
      await mkdir(directory, { recursive: true });
      await Promise.all(
        (await readdir(appRoot))
          .filter(name => name !== "public" && !name.startsWith(".env"))
          .map(async name =>
            symlink(join(appRoot, name), join(directory, name)),
          ),
      );
    }
    const port = await freePort();
    const origin = `http://localhost:${String(port)}`;
    const env: Record<string, string> = {
      HTTPS_PROXY: proxy.url,
      HTTP_PROXY: proxy.url,
      NODE_MAILER_FROM: "hello@site.test",
      NODE_MAILER_HOST: "127.0.0.1",
      NODE_MAILER_PASSWORD: "unused",
      NODE_MAILER_PORT: String(mail.port),
      NODE_MAILER_USER: id,
      NO_PROXY: "localhost,127.0.0.1",
      // Every visitor of a journey has an address of their own, passed on the
      // way a reverse proxy does, so they don't share a rate limit.
      VITNODE_TRUSTED_PROXY_HOPS: "1",
      VITNODE_EMAIL_QUEUE_KEY: cronSecret,
    };
    if (source.kind === "dev") {
      const { secrets } = await configureProject({
        cronSecret,
        databaseUrl: database.urlOf(id),
        extra: env,
        origin,
        port,
        profile: source.profile,
        projectRoot: source.project,
      });
      session.secrets.push(...secrets);
    } else {
      Object.assign(env, {
        CRON_SECRET: cronSecret,
        PORT: String(port),
        POSTGRES_URL: database.urlOf(id),
        VITNODE_WEB_URL: origin,
      });
    }
    const boot = async () => {
      const started = session.start({
        ...(source.kind === "dev"
          ? { args: ["run", "dev"], command: source.profile.packageManager }
          : {
              args: [join(directory, "node_modules/.bin/vitnode"), "start"],
              command: "node",
              env,
            }),
        cwd: directory,
        log: id,
      });
      await waitForHealthy({
        origin,
        process: started,
        signal: AbortSignal.timeout(BOOT_MS),
      });

      return started;
    };
    const site: Site = {
      cronSecret,
      database: id,
      id,
      origin,
      process: await boot(),
      restart: async () => {
        await site.stop();
        site.process = await boot();
      },
      stop: async () => {
        await site.process.stop();
      },
    };
    sites.set(id, site);

    return site;
  };

  const ready: Promise<Site>[] = [];
  const refill = () => {
    while (ready.length < spare) {
      const next = createSite();
      // Reported to whoever takes it, not as an unhandled rejection.
      next.catch(() => undefined);
      ready.push(next);
    }
  };

  const problems: string[] = [];
  /** In the background: a journey does not wait for an orderly shutdown. */
  const remove = (site: Site): void => {
    sites.delete(site.id);
    const removal = (async () => {
      await site.stop();
      await database.query(`DROP DATABASE "${site.database}" WITH (FORCE)`);
    })();
    removals.push(
      removal.catch((error: unknown) => {
        problems.push(
          `${site.id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }),
    );
  };

  /** `POST /<site>/<action>`; `POST /sites` hands out a new one. */
  const actions: Record<
    string,
    (site: Site, body: Record<string, unknown>) => Promise<unknown>
  > = {
    cron: async site => {
      const response = await fetch(`${site.origin}/api/@vitnode/core/cron`, {
        // Without a JSON content type the API takes a POST for a form of
        // another site and refuses it, as the cron docs say.
        headers: {
          authorization: `Bearer ${site.cronSecret}`,
          "content-type": "application/json",
        },
        method: "POST",
        signal: AbortSignal.timeout(60_000),
      });

      return { status: response.status, text: await response.text() };
    },
    log: async site => ({ tail: site.process.tail(40) }),
    mail: async site => mail.messages(site.id),
    query: async (site, body) =>
      database.query(String(body.sql), site.database),
    "refuse-mail": async (site, body) => {
      mail.refuse(site.id, Number(body.count));
    },
    remove: async site => {
      remove(site);
    },
    restart: async site => site.restart(),
  };

  const server = createServer((request, response) => {
    const answer = (status: number, body: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body ?? null));
    };
    const handle = async () => {
      if (request.headers.authorization !== `Bearer ${token}`) {
        answer(403, { error: "forbidden" });

        return;
      }
      const [, target = "", action = ""] = (request.url ?? "").split("/");
      if (target === "sites") {
        refill();
        const next = ready.shift() ?? createSite();
        served += 1;
        const { id, origin } = await next;
        refill();
        answer(200, { id, origin });

        return;
      }
      const site = sites.get(target);
      if (!site || !Object.hasOwn(actions, action)) {
        answer(404, { error: `Unknown ${target}/${action}` });

        return;
      }
      const text = await readBody(request);
      answer(
        200,
        await actions[action](
          site,
          text === "" ? {} : (JSON.parse(text) as Record<string, unknown>),
        ),
      );
    };
    handle().catch((error: unknown) => {
      answer(500, {
        details:
          error && typeof error === "object" && "details" in error
            ? error.details
            : [],
        error: error instanceof Error ? error.message : String(error),
      });
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  refill();

  return {
    blocked: proxy.attempts,
    close: async () => {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
      await Promise.allSettled(ready);
      await Promise.all(removals);
      await Promise.all([...sites.values()].map(async site => site.stop()));
      await mail.close();
      await proxy.close();
      if (problems.length > 0) throw new Error(problems.join("; "));
    },
    served: () => served,
    token,
    url: `http://127.0.0.1:${String(address && typeof address === "object" ? address.port : 0)}`,
  };
};
