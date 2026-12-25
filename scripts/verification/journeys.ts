import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, relative } from "node:path";

import type { Browser, JourneyId, Tier } from "../../e2e/catalog.ts";
import type { JourneyOutcome, JourneyReport } from "../../e2e/reporter.ts";
import type { RunFile } from "../../e2e/run-file.ts";
import type { Result } from "./report.ts";
import type { DisposablePostgres } from "./runtime/postgres.ts";
import type { Case } from "./selection/plan.ts";
import type { SiteHost } from "./sites/site-host.ts";

import { browsersOf, JOURNEY_IDS, journeyOf } from "../../e2e/catalog.ts";
import { VerificationError } from "./errors.ts";
import { createProject } from "./install.ts";
import { prepareProduction } from "./production.ts";
import { profileOf } from "./profiles.ts";
import { runSession, type Session, type SessionOptions } from "./session.ts";
import { MINUTE } from "./session.ts";
import {
  addPolish,
  configureCustomerApp,
  CUSTOMER_PACKAGES,
} from "./sites/customer-app.ts";
import { startSiteHost } from "./sites/site-host.ts";

const TEMPLATE = "template_migrated";
const TITLE = "Browser journeys";

export interface JourneyOptions extends SessionOptions {
  /** Browsers to use; every journey's own ones for the tier when unset. */
  browsers?: readonly Browser[];
  /** One shard of a plan: exactly these run, and nothing is split again. */
  cases?: readonly Case[];
  /** Also run the smoke journeys against `vitnode dev`. */
  dev: boolean;
  ids: readonly JourneyId[];
  /** Runs the whole selection this many times, each on new sites. */
  repeat: number;
  shard?: { current: number; total: number };
  tier: Tier;
  workers: number;
}

/** The app every journey runs against: Blog, Forum, local email and uploads. */
const PROFILE = {
  ...profileOf("bun-community"),
  packages: [...profileOf("bun-community").packages, ...CUSTOMER_PACKAGES],
};

const createCustomerProject = async (session: Session, folder = "app") => {
  const project = await createProject(session, PROFILE, folder, async root =>
    configureCustomerApp(session, join(root, PROFILE.appDirectory)),
  );
  await session.stage(
    `add a second language${folder === "app" ? "" : ` (${folder})`}`,
    MINUTE,
    async signal =>
      addPolish(session, {
        appRoot: join(project, PROFILE.appDirectory),
        signal,
      }),
  );

  return project;
};

const describeFailure = ({
  browser,
  durationMs,
  failure,
  id,
}: JourneyOutcome): string[] =>
  failure === null
    ? []
    : [
        `${id} in ${browser} (${failure.kind}, ${(durationMs / 1000).toFixed(1)}s)`,
        `  phase: ${failure.phase ?? "before the first one"}${failure.after ? `, after "${failure.after}"` : ""}`,
        ...failure.visitors.map(
          ({ role, route }) => `  ${role} was at ${route}`,
        ),
        ...failure.message
          .split("\n")
          .slice(0, 24)
          .map(line => `  ${line}`),
        `  repeat it: bun run e2e:selected --ids ${id}`,
      ];

/** Playwright looks below `HOME`, which a run replaces with an empty one. */
const browsersPath = (): string =>
  process.env.PLAYWRIGHT_BROWSERS_PATH ??
  join(
    homedir(),
    process.platform === "darwin" ? "Library/Caches" : ".cache",
    "ms-playwright",
  );

/** Runs Playwright once and holds its report against what was asked for. */
const runPlaywright = async (
  session: Session,
  {
    browsers,
    cases,
    dev,
    host,
    ids,
    name,
    shard,
    signal,
    deadline,
    workers,
  }: {
    browsers: readonly Browser[];
    cases?: readonly Case[];
    deadline: number;
    dev?: true;
    host: SiteHost;
    ids: readonly JourneyId[];
    name: string;
    shard?: JourneyOptions["shard"];
    signal: AbortSignal;
    workers: number;
  },
): Promise<JourneyReport> => {
  const output = join(session.artifacts, name);
  await mkdir(output, { recursive: true });
  const runFile = join(session.work, `${name}.json`);
  const run: RunFile = {
    browsers: [...browsers],
    ...(cases ? { cases: [...cases] } : {}),
    deadline,
    ...(dev ? { dev } : {}),
    formatVersion: 1,
    host: { token: host.token, url: host.url },
    ids: [...ids],
    output,
    runId: session.runId,
  };
  await writeFile(runFile, JSON.stringify(run), { mode: 0o600 });

  const { code, output: printed } = await session.run({
    args: [
      join(session.root, "node_modules/@playwright/test/cli.js"),
      "test",
      `--config=${join(session.root, "e2e/playwright.config.ts")}`,
      `--workers=${String(workers)}`,
      ...(shard
        ? [`--shard=${String(shard.current)}/${String(shard.total)}`]
        : []),
    ],
    command: "node",
    cwd: join(session.root, "e2e"),
    env: {
      E2E_RUN_FILE: runFile,
      ...(process.env.E2E_BLOB ? { E2E_BLOB: process.env.E2E_BLOB } : {}),
      PLAYWRIGHT_BLOB_OUTPUT_DIR: join(output, "blob"),
      PLAYWRIGHT_BROWSERS_PATH: browsersPath(),
    },
    log: `playwright-${name}`,
    // Playwright works in the checkout. Its children end with it, and looking
    // for others by folder could find the developer's own processes.
    runDirectory: session.work,
    signal,
  });
  session.evidence.push(
    relative(session.artifacts, join(output, "journeys.json")),
  );

  const reportFile = join(output, "journeys.json");
  if (!existsSync(reportFile)) {
    throw new VerificationError(
      "journeys-incomplete",
      "Playwright ended without a report.",
      printed.split("\n").slice(-30),
    );
  }
  const report = JSON.parse(
    await readFile(reportFile, "utf8"),
  ) as JourneyReport;
  // Raw traces and downloads stay on this machine, and only until now.
  await rm(join(output, "playwright"), { force: true, recursive: true });

  const failed = report.journeys.filter(({ status }) => status === "failed");
  if (failed.length > 0) {
    throw new VerificationError(
      failed.every(({ failure }) => failure?.kind === "prerequisite")
        ? "journey-blocked"
        : "journey-failed",
      `${String(failed.length)} of ${String(report.journeys.length)} journeys failed: ${failed.map(({ id }) => id).join(", ")}.`,
      failed.flatMap(describeFailure),
    );
  }
  const skipped = report.journeys.filter(({ status }) => status === "skipped");
  const seen = new Set(
    report.journeys.map(({ browser, id }) => `${id}/${browser}`),
  );
  const missing = report.discovered.filter(id => !seen.has(id));
  const problems = [
    ...report.errors,
    ...skipped.map(({ id }) => `${id} was skipped`),
    ...missing.map(id => `${id} never ran`),
    ...(report.journeys.length === seen.size ? [] : ["A journey ran twice"]),
  ];
  // A shard sees only its part; the verdict compares the union.
  if (!shard) {
    const wanted =
      cases ??
      ids.flatMap(id =>
        browsers
          .filter(
            browser =>
              browser === "chromium" ||
              browsersOf(id, "full").includes(browser),
          )
          .map((browser): Case => `${id}/${browser}`),
      );
    problems.push(
      ...wanted
        .filter(id => !report.discovered.includes(id))
        .map(id => `${id} has no spec`),
    );
  }
  if (problems.length > 0 || code !== 0) {
    throw new VerificationError(
      "journeys-incomplete",
      "Not every selected journey has a result.",
      problems.length > 0 ? problems : printed.split("\n").slice(-30),
    );
  }

  return report;
};

const checkReport = (
  session: Session,
  report: JourneyReport,
  where: string,
) => {
  report.journeys.forEach(({ browser, durationMs, id, screenshots, steps }) => {
    session.check(
      `${id}${where}`,
      `${browser}, ${(durationMs / 1000).toFixed(1)}s: ${steps.join(" → ")}`,
    );
    session.evidence.push(
      ...screenshots.map(
        file =>
          `${where === "" ? "journeys" : where.slice(1).split("/")[0]}/${file}`,
      ),
    );
  });
};

/** Scaffolds, configures, builds and migrates the app the journeys need. */
const prepareSites = async (
  session: Session,
  database: DisposablePostgres,
  spare: number,
): Promise<SiteHost> => {
  const project = await createCustomerProject(session);
  await prepareProduction(session, {
    database,
    name: TEMPLATE,
    profile: PROFILE,
    project,
  });
  const host = await startSiteHost({
    boot: {
      appRoot: join(project, PROFILE.appDirectory),
      kind: "production",
      template: TEMPLATE,
    },
    database,
    session,
    spare,
  });
  session.onTeardown("sites", host.close);

  return host;
};

export const runJourneys = async (options: JourneyOptions): Promise<Result> => {
  const { cases, ids, tier, workers } = options;
  // The plan has already split its cases.
  const shard = cases ? undefined : options.shard;
  const browsers =
    options.browsers ??
    (cases
      ? [...new Set(cases.map(name => name.split("/")[1] as Browser))]
      : [...new Set(ids.flatMap(id => browsersOf(id, tier)))]);
  const deadline = Date.now() + options.deadlineMs;
  const devIds = options.dev ? ids.filter(id => journeyOf(id).dev) : [];

  return runSession(
    {
      ...options,
      kind: "journeys",
      profile: "bun-community",
      title: TITLE,
    },
    async session => {
      const { check, stage } = session;
      const database = await stage(
        "start PostgreSQL",
        4 * MINUTE,
        session.startDatabase,
      );
      const host = await prepareSites(session, database, Math.min(workers, 4));

      for (let round = 1; round <= options.repeat; round += 1) {
        const name = round === 1 ? "journeys" : `journeys-${String(round)}`;
        const report = await stage(
          `production journeys${round === 1 ? "" : `, run ${String(round)}`}`,
          60 * MINUTE,
          async signal =>
            runPlaywright(session, {
              browsers,
              cases,
              deadline,
              host,
              ids,
              name,
              shard,
              signal,
              workers,
            }),
        );
        checkReport(session, report, round === 1 ? "" : `/${name}`);
      }
      check("sites.fresh", `${String(host.served())} sites, one per journey`);
      check(
        "sites.outbound",
        host.blocked().length === 0
          ? "no request left this machine"
          : `refused: ${host.blocked().join(", ")}`,
      );

      if (devIds.length > 0) {
        const project = await createCustomerProject(session, "dev");
        await stage("dev journeys", 15 * MINUTE, async signal => {
          const devHost = await startSiteHost({
            boot: { kind: "dev", profile: PROFILE, project },
            database,
            session,
            spare: 0,
          });
          session.onTeardown("dev site", devHost.close);
          const report = await runPlaywright(session, {
            browsers: ["chromium"],
            deadline,
            dev: true,
            host: devHost,
            ids: devIds,
            name: "dev",
            signal,
            workers: 1,
          });
          checkReport(session, report, "/dev");
        });
      }

      const partial = JOURNEY_IDS.length - ids.length;
      if (partial > 0) {
        session.skip(
          "journeys.other",
          `${String(partial)} catalog entries were not selected: ${JOURNEY_IDS.filter(id => !ids.includes(id)).join(", ")}`,
        );
      }
      if (!options.dev) {
        session.skip("journeys.dev", "the clean dev boot was not requested");
      }
    },
  );
};

/**
 * Keeps a prepared app until Ctrl+C, so a spec can be run and changed without
 * packing, installing and building in between.
 */
export const runServe = async (
  options: SessionOptions & { serveFile: string },
): Promise<Result> =>
  runSession(
    {
      ...options,
      kind: "journeys",
      profile: "bun-community",
      title: "Journey workbench",
    },
    async session => {
      const database = await session.stage(
        "start PostgreSQL",
        4 * MINUTE,
        session.startDatabase,
      );
      const host = await prepareSites(session, database, 2);
      const run: RunFile = {
        browsers: ["chromium"],
        deadline: null,
        formatVersion: 1,
        host: { token: host.token, url: host.url },
        ids: JOURNEY_IDS,
        output: join(session.artifacts, "journeys"),
        runId: session.runId,
      };
      await writeFile(options.serveFile, JSON.stringify(run), { mode: 0o600 });
      session.onTeardown("serve file", async () => {
        // The app that was started last owns the file.
        const current = await readFile(options.serveFile, "utf8").catch(
          () => "",
        );
        if (current.includes(JSON.stringify(session.runId))) {
          await rm(options.serveFile, { force: true });
        }
      });
      console.log(
        "\n  Ready. In another terminal: bunx playwright test -c e2e --grep AUTH-01\n  Ctrl+C removes everything.",
      );
      await new Promise<void>(resolve => {
        options.signal.addEventListener("abort", () => resolve(), {
          once: true,
        });
      });
    },
  );
