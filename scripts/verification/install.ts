import { existsSync } from "node:fs";
import { join } from "node:path";

import type { ProfileName } from "./profiles.ts";
import type { Result } from "./report.ts";
import type { DisposablePostgres } from "./runtime/postgres.ts";
import type { Session, SessionOptions } from "./session.ts";

import { expectEqual, readSchema } from "./checks.ts";
import { VerificationError } from "./errors.ts";
import {
  type GeneratedRange,
  verifyGeneratedRanges,
  verifyInstalledTree,
  verifyLockfile,
} from "./packages/installed-tree.ts";
import { type Profile, profileOf } from "./profiles.ts";
import {
  configureProject,
  inspectImports,
  inspectRegistrationPage,
  inspectScaffold,
  listMigrations,
} from "./project.ts";
import { waitForHealthy, waitForStatus } from "./runtime/health.ts";
import { freePort } from "./runtime/ports.ts";
import { MINUTE, runSession } from "./session.ts";

const PROJECT_NAME = "my-vitnode";

export interface InstallOptions extends SessionOptions {
  profile: ProfileName;
}

/** Proves that the project holds the candidate's packages and pins them. */
export const verifyPackages = async (
  session: Session,
  profile: Profile,
  project: string,
  label = "",
): Promise<void> => {
  const { candidate, candidateDirectory, check, root, stage } = session;
  await stage(`verify installed packages${label}`, 2 * MINUTE, async () => {
    const expected = profile.packages;
    const installed = await verifyInstalledTree({
      candidate,
      checkoutRoot: root,
      directory: candidateDirectory,
      expected,
      projectRoot: project,
      temporary: session.env.TMPDIR,
    });
    check(
      `packages.identical${label}`,
      installed
        .map(
          ({ files, name, version }) =>
            `${name}@${version} (${String(files)} files)`,
        )
        .join(", "),
    );
    const lockfile = await verifyLockfile({
      candidate,
      expected,
      manager: profile.packageManager,
      projectRoot: project,
    });
    check(`packages.locked${label}`, `${lockfile.file} ${lockfile.digest}`);
  });
};

/**
 * Checks the generated ranges. What the scaffold is known to get wrong is
 * reported as not checked, so it stays visible until it is fixed.
 */
export const inspectRanges = async (
  { candidate, skip }: Session,
  { reportedFiles = [], reportedRanges = [] }: Profile,
  directory: string,
): Promise<GeneratedRange[]> => {
  reportedFiles
    .filter(file => !existsSync(join(directory, file)))
    .forEach(file => {
      skip(
        `defect.${file.replace(/^\./, "")}`,
        "the generated README needs it, but it is missing",
      );
    });
  const { version } = candidate.target;
  const ranges = await verifyGeneratedRanges(
    directory,
    candidate,
    reportedRanges,
  );
  const [wrong, right] = [false, true].map(expected =>
    ranges.filter(({ spec }) => spec.endsWith(version) === expected),
  );
  wrong.forEach(({ field, manifest, name, spec }) => {
    skip(
      `defect.${manifest}`,
      `${field}.${name} is "${spec}" instead of "^${version}"`,
    );
  });

  return right;
};

/** Scaffolds a project, installs it and proves which packages it got. */
export const createProject = async (
  session: Session,
  profile: Profile,
  folder = "app",
  /** What the site owner changes before the first install. */
  customize?: (project: string) => Promise<void>,
): Promise<string> => {
  const { check, registry, stage } = session;
  // The second project of a run repeats the checks but not their names.
  const label = folder === "app" ? "" : ` (${folder})`;

  const project = await stage(
    `scaffold with the packed CLI${label}`,
    // An interactive setup installs and generates a migration as well.
    (profile.interactive ? 9 : 3) * MINUTE,
    async signal => {
      const directory = await session.scaffold({
        answers: profile.answers,
        args: profile.scaffoldArgs,
        folder,
        name: PROJECT_NAME,
        nameArgument: !profile.interactive,
        signal,
      });
      check(
        `scaffold.shape${label}`,
        await inspectScaffold(directory, profile),
      );
      const ranges = await inspectRanges(session, profile, directory);
      check(
        `scaffold.ranges${label}`,
        [...new Set(ranges.map(({ name, spec }) => `${name}@${spec}`))].join(
          ", ",
        ),
      );
      await customize?.(directory);

      return directory;
    },
  );

  if (!profile.interactive) {
    await stage(`install dependencies${label}`, 8 * MINUTE, async signal => {
      const before = registry.stats();
      await session.install({
        cwd: project,
        log: `install-${folder}`,
        manager: profile.packageManager,
        signal,
      });
      const { cached, upstream } = registry.stats();
      check(
        `install.completed${label}`,
        `${String(upstream - before.upstream)} third-party tarballs downloaded, ${String(cached - before.cached)} cached`,
      );
    });
  }
  await verifyPackages(session, profile, project, label);

  return project;
};

/**
 * The documented development path: `dev` prepares an empty database by itself,
 * a restart changes nothing, and a missing database is reported. Leaves
 * PostgreSQL stopped.
 */
export const verifyDevBoot = async (
  session: Session,
  profile: Profile,
  project: string,
): Promise<DisposablePostgres> => {
  const { check, stage } = session;
  const postgres = await stage(
    "start PostgreSQL",
    4 * MINUTE,
    session.startDatabase,
  );

  const port = await freePort();
  const origin = `http://localhost:${String(port)}`;
  const boot = async (name: string, signal: AbortSignal) => {
    const started = session.start({
      args: ["run", "dev"],
      command: profile.packageManager,
      cwd: project,
      log: name,
    });
    await waitForHealthy({ origin, process: started, signal });

    return started;
  };

  const first = await stage("first boot", 4 * MINUTE, async signal => {
    const configured = await configureProject({
      databaseUrl: postgres.url,
      origin,
      port,
      profile,
      projectRoot: project,
    });
    session.secrets.push(...configured.secrets);
    expectEqual(
      "unexpected",
      "The database was not empty before the first boot.",
      await postgres.query(
        "select count(*) from information_schema.tables where table_schema = 'public'",
      ),
      [["0"]],
    );

    const started = await boot("boot-1", signal);
    check("app.ready", "/api/health and /api/health/ready report ok");
    check("app.registration", await inspectRegistrationPage(origin, signal));
    check("app.imports", await inspectImports(project, profile));
    const migrations = await listMigrations(project, profile);
    const schema = await readSchema(postgres);
    expectEqual(
      "unexpected",
      "The first boot did not generate and apply one migration.",
      {
        applied: schema.journal.map(row => row.split(" ")[0]),
        generated: migrations.length,
      },
      { applied: migrations, generated: 1 },
    );
    expectEqual(
      "unexpected",
      "A new installation already has members.",
      schema.users,
      0,
    );
    check(
      "database.fresh",
      `${String(schema.tables)} tables, ${String(schema.roles)} roles, 0 members, migration ${migrations.join(", ")}`,
    );
    await started.stop();

    return { migrations, schema };
  });

  const running = await stage("restart", 3 * MINUTE, async signal => {
    const started = await boot("boot-2", signal);
    await inspectRegistrationPage(origin, signal);
    expectEqual(
      "unexpected",
      "Restarting changed the database or its migrations.",
      {
        migrations: await listMigrations(project, profile),
        schema: await readSchema(postgres),
      },
      first,
    );
    check(
      "app.restart",
      "ready again, same columns, roles and migration journal",
    );

    return started;
  });

  await stage("database outage", 2 * MINUTE, async signal => {
    await postgres.stop();
    await waitForStatus({
      httpStatus: 503,
      origin,
      process: running,
      signal,
      status: "unavailable",
    });
    await postgres.start(signal);
    await waitForHealthy({ origin, process: running, signal });
    check("outage.readiness", "503 unavailable, then ok again");

    await running.stop();
    await postgres.stop();
    const offline = session.start({
      args: ["run", "dev"],
      command: profile.packageManager,
      cwd: project,
      log: "boot-offline",
    });
    const exited = await Promise.race([
      offline.exited,
      new Promise<null>(resolve => {
        signal.addEventListener("abort", () => {
          resolve(null);
        });
      }),
    ]);
    const useful = /ECONNREFUSED|could not connect to the database/i.test(
      offline.output(),
    );
    if (exited === null || exited.code === 0 || !useful) {
      throw new VerificationError(
        "database-unavailable",
        exited === null
          ? "Starting without a database did not end."
          : `Starting without a database exited with ${String(exited.code)}${useful ? "" : " and no reason"}.`,
        [offline.tail(15)],
      );
    }
    check(
      "outage.boot",
      `exits with ${String(exited.code)} and names the connection`,
    );
  });

  return postgres;
};

/**
 * One clean installation: packs this checkout (or takes a packed candidate),
 * scaffolds a project with the packed CLI outside the repository, installs it
 * from a registry that has no other VitNode packages, proves the installed
 * bytes, and runs it on an empty database.
 */
export const runInstall = async (options: InstallOptions): Promise<Result> => {
  const profile = profileOf(options.profile);

  return runSession(
    { ...options, kind: "install", title: "Clean install" },
    async session => {
      await verifyDevBoot(
        session,
        profile,
        await createProject(session, profile),
      );
    },
  );
};
