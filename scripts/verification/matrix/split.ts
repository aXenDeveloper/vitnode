import { existsSync } from "node:fs";
import { join } from "node:path";

import type { Session } from "../session.ts";
import type { Address } from "./client.ts";
import type { Community } from "./community.ts";

import { expectEqual } from "../checks.ts";
import { VerificationError } from "../errors.ts";
import { createProject } from "../install.ts";
import { prepareProduction } from "../production.ts";
import { type Profile, profileOf } from "../profiles.ts";
import {
  configureProject,
  fillEnvironment,
  inspectImports,
  inspectRegistrationPage,
} from "../project.ts";
import { waitForHealthy } from "../runtime/health.ts";
import { freePort } from "../runtime/ports.ts";
import { MINUTE } from "../session.ts";
import { CORE, poll } from "./client.ts";
import { openCommunity, revisitCommunity, verifySocket } from "./community.ts";
import {
  DATABASE,
  localhost,
  verifyOutage,
  verifyRestart,
} from "./production.ts";

const reinstall = async (
  session: Session,
  profile: Profile,
  project: string,
): Promise<void> => {
  await session.stage("install from the lockfile", 5 * MINUTE, async signal => {
    await session.run({
      args: ["install", "--frozen-lockfile"],
      command: profile.packageManager,
      cwd: project,
      log: "install-frozen",
      reason: "install-failed",
      signal,
    });
    session.check("install.frozen", "the committed lockfile fits package.json");
  });
};

/** What a browser asks before and after it calls an API on another origin. */
const verifyCors = async (
  session: Session,
  { api, web }: Address,
  signal: AbortSignal,
): Promise<void> => {
  const ask = async (origin: string) => {
    const response = await fetch(`${api}${CORE}/users/sign_in`, {
      headers: {
        "access-control-request-headers": "content-type",
        "access-control-request-method": "POST",
        origin,
      },
      method: "OPTIONS",
      signal,
    });

    return {
      credentials: response.headers.get("access-control-allow-credentials"),
      origin: response.headers.get("access-control-allow-origin"),
    };
  };
  expectEqual(
    "unexpected",
    "The API lets the wrong sites call it from a browser.",
    { other: (await ask("http://other.test")).origin, site: await ask(web) },
    { other: null, site: { credentials: "true", origin: web } },
  );
  session.check(
    "split.cors",
    `${api} accepts credentials from ${web} and from no other origin`,
  );
};

/**
 * The one check only a browser can make: the page of one origin calls the API
 * on another, and the session cookie comes back with it.
 */
const verifyBrowser = async (
  session: Session,
  { api, web }: Address,
  { member }: Community,
  signal: AbortSignal,
): Promise<void> => {
  const { code, output } = await session.run({
    args: [join(session.root, "scripts/verification/matrix/browser.ts")],
    command: "node",
    cwd: session.root,
    env: {
      BROWSER_ACCOUNT: JSON.stringify(member),
      BROWSER_API: api,
      BROWSER_WEB: web,
      ...(process.env.PLAYWRIGHT_BROWSERS_PATH
        ? { PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH }
        : {}),
    },
    log: "browser",
    runDirectory: session.work,
    signal,
  });
  if (code === 3) {
    throw new VerificationError(
      "prerequisite-missing",
      "Everything but the browser part passed: Chromium is not installed.",
      ["bunx playwright install chromium"],
    );
  }
  if (code !== 0) {
    throw new VerificationError(
      "unexpected",
      "Signing in from the site's own page did not work across origins.",
      output.split("\n").slice(-25),
    );
  }
  session.check("split.browser", output.trim().split("\n").at(-1) ?? "");
};

/** The site and the API as two servers on two ports, started by Turborepo. */
export const verifySplit = async (session: Session): Promise<void> => {
  const profile = profileOf("split-forum");
  const { check, stage } = session;
  const project = await createProject(session, profile);
  await reinstall(session, profile, project);
  const database = await stage(
    "start PostgreSQL",
    4 * MINUTE,
    session.startDatabase,
  );
  const [apiPort, webPort] = [await freePort(), await freePort()];
  const address: Address = { api: localhost(apiPort), web: localhost(webPort) };
  const { secrets } = await configureProject({
    databaseUrl: database.urlOf(DATABASE),
    origin: address.web,
    port: apiPort,
    profile,
    projectRoot: project,
  });
  session.secrets.push(...secrets);
  const webRoot = join(project, profile.webDirectory ?? "");
  // The scaffold already renamed this template.
  await fillEnvironment({
    extra: { PORT: String(webPort) },
    target: join(webRoot, ".env"),
    template: join(webRoot, ".env"),
    values: { CRON_SECRET: secrets[0], VITNODE_API_URL: address.api },
  });
  await prepareProduction(session, {
    database,
    name: DATABASE,
    profile,
    project,
  });
  if (existsSync(join(webRoot, "migrations"))) {
    throw new VerificationError(
      "scaffold-mismatch",
      "The site of a split deployment has migrations of its own.",
    );
  }

  const boot = async (log: string, signal: AbortSignal) => {
    const started = session.start({
      args: ["run", "start"],
      command: profile.packageManager,
      cwd: project,
      log,
    });
    await waitForHealthy({ origin: address.api, process: started, signal });
    // Without an API of its own the site has no health probe.
    await poll(
      { signal, timeoutMs: 60_000, what: "The site's first answer" },
      async () =>
        fetch(`${address.web}/`, { signal }).then(
          ({ status }) => status,
          () => 0,
        ),
      status => status === 200,
    );

    return started;
  };

  const { community, server } = await stage(
    "production boot",
    4 * MINUTE,
    async signal => {
      check("production.imports", await inspectImports(project, profile));
      const started = await boot("start-1", signal);
      check(
        "production.ready",
        "the API's health probes report ok, the site answers",
      );
      check(
        "production.registration",
        await inspectRegistrationPage(address.web, signal),
      );
      await verifyCors(session, address, signal);
      const opened = await openCommunity(session, profile, address, signal);
      await verifySocket(session, profile, opened);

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
    await verifyOutage(session, database, restarted, address.api, signal);
  });
  await stage("browser across two origins", 2 * MINUTE, async signal =>
    verifyBrowser(session, address, community, signal),
  );
};
