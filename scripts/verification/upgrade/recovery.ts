import { appendFile, cp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { Session } from "../session.ts";
import type { Upgraded } from "./index.ts";
import type { Target } from "./migrations.ts";
import type { Snapshot } from "./snapshot.ts";

import { expectEqual } from "../checks.ts";
import { VerificationError } from "../errors.ts";
import { createProject } from "../install.ts";
import { verifyInstalledTree } from "../packages/installed-tree.ts";
import { prepareProduction } from "../production.ts";
import { listMigrations } from "../project.ts";
import { MINUTE } from "../session.ts";
import { copySources, digestTree } from "./backup.ts";
import { expectRefusal } from "./controls.ts";
import { followSetupGuides, makeItTheirs, PROFILE } from "./customer.ts";
import { extendTable, NOTE } from "./extension.ts";
import {
  columnsOf,
  constraintsOf,
  countRows,
  digestOf,
  expectDeployed,
  journalOf,
  runVitnode,
  statusOf,
} from "./migrations.ts";
import {
  BEFORE,
  cloneDatabase,
  copySite,
  DATABASE,
  startCopy,
} from "./site.ts";
import { expectSame, observe } from "./snapshot.ts";
import { settle, signEverybodyIn } from "./visit.ts";

const FRESH = "fresh_install";
const MIGRATE = ["db", "migrate", "--yes"];

/** A database as it was before the upgrade, and a project to deploy to it. */
const rehearse = async (
  session: Session,
  { hosting, project }: Upgraded,
  name: string,
  signal: AbortSignal,
  from = BEFORE,
): Promise<Target & { migrations: string }> => {
  await cloneDatabase(hosting, from, name);
  // The app sits below a project folder, as `vitnode` helpers expect.
  const copy = await copySite(session, {
    app: join(project, PROFILE.appDirectory),
    name: join(name, PROFILE.appDirectory),
  });

  return {
    database: hosting.database,
    log: name,
    migrations: join(copy, "migrations"),
    name,
    project: join(session.work, "copies", name),
    signal,
  };
};

/** Everything a migration could have changed in the structure. */
const structureOf = async ({ database, name }: Target) => ({
  columns: await columnsOf(database, name),
  constraints: await constraintsOf(database, name),
  journal: await journalOf(database, name),
});

const firstDifferences = (left: string[], right: string[]): string[] => [
  ...left
    .filter(line => !right.includes(line))
    .map(line => `only left  ${line}`),
  ...right
    .filter(line => !left.includes(line))
    .map(line => `only right ${line}`),
];

/**
 * A migration that fails halfway takes the ones before it back with it, and
 * the command says so with its exit code.
 */
export const verifyFailedMigration = async (
  session: Session,
  upgraded: Upgraded,
): Promise<void> => {
  const { check, stage } = session;
  await stage("recovery: failed migration", 2 * MINUTE, async signal => {
    const target = await rehearse(session, upgraded, "failed", signal);
    const before = {
      ...(await structureOf(target)),
      rows: await countRows(target.database, target.name),
    };
    const last = upgraded.delta.migrations.at(-1) ?? "";
    const broken = `${String(Number(last.slice(0, 14)) + 1)}_broken`;
    await cp(join(target.migrations, last), join(target.migrations, broken), {
      recursive: true,
    });
    await writeFile(
      join(target.migrations, broken, "migration.sql"),
      [
        'CREATE TABLE "half_done" ("id" integer);',
        'ALTER TABLE "there_is_no_such_table" ADD COLUMN "x" integer;',
      ].join("\n--> statement-breakpoint\n"),
    );
    const { code, output } = await runVitnode(session, target, MIGRATE, true);
    if (code === 0 || !output.includes("there_is_no_such_table")) {
      throw new VerificationError(
        "upgrade-mismatch",
        `A failing migration exited with ${String(code)} and did not name its cause.`,
        output.split("\n").slice(-20),
      );
    }
    expectEqual(
      "upgrade-mismatch",
      "A failed migration left part of the upgrade behind.",
      {
        ...(await structureOf(target)),
        rows: await countRows(target.database, target.name),
      },
      before,
    );
    const { applied, pending } = await statusOf(session, target);
    check(
      "recovery.rollback",
      `exit ${String(code)} naming the missing table; ${String(applied)} applied and ${String(pending)} pending as before, the good migration ahead of it rolled back too`,
    );

    await rm(join(target.migrations, broken), { recursive: true });
    await runVitnode(session, target, MIGRATE);
    await expectDeployed(session, target, upgraded.delta.migrations);
    check(
      "recovery.retry",
      "without the broken migration the same database upgrades",
    );
  });
};

/**
 * Seeding runs after the migrations are committed. If it fails, the schema is
 * new, the command fails, and running it again finishes the work.
 */
export const verifyFailedSeed = async (
  session: Session,
  upgraded: Upgraded,
): Promise<void> => {
  const { check, stage } = session;
  await stage("recovery: failed seed", 2 * MINUTE, async signal => {
    const target = await rehearse(session, upgraded, "unseeded", signal);
    const { database, name } = target;
    await database.query(
      `create function refuse_seed() returns trigger language plpgsql as
         $$ begin raise exception 'seed refused by the rehearsal'; end $$;
       create trigger refuse_seed before insert on core_languages
         for each statement execute function refuse_seed()`,
      name,
    );
    const { code, output } = await runVitnode(session, target, MIGRATE, true);
    // The statement, not PostgreSQL's reason: the CLI leaves that one out.
    if (code === 0 || !output.includes('insert into "core_languages"')) {
      throw new VerificationError(
        "upgrade-mismatch",
        `A failing seed exited with ${String(code)} and did not name its statement.`,
        output.split("\n").slice(-20),
      );
    }
    await expectDeployed(session, target, upgraded.delta.migrations);
    await database.query(
      "drop trigger refuse_seed on core_languages; drop function refuse_seed()",
      name,
    );
    await runVitnode(session, target, MIGRATE);
    await expectDeployed(session, target, upgraded.delta.migrations);
    check(
      "recovery.seed",
      `exit ${String(code)} with the migrations committed, and the same command completes afterwards`,
    );
  });
};

/** Two deployments at the same moment, as two servers of one site would do. */
export const verifyConcurrentDeploys = async (
  session: Session,
  upgraded: Upgraded,
): Promise<void> => {
  const { check, stage } = session;
  await stage("recovery: two deployments", 2 * MINUTE, async signal => {
    const target = await rehearse(session, upgraded, "twice", signal);
    const codes = (
      await Promise.all(
        ["first", "second"].map(async log =>
          runVitnode(
            session,
            { ...target, log: `twice-${log}` },
            MIGRATE,
            true,
          ),
        ),
      )
    ).map(({ code }) => code);
    if (!codes.includes(0)) {
      throw new VerificationError(
        "upgrade-mismatch",
        "Neither of two simultaneous deployments succeeded.",
      );
    }
    await expectDeployed(session, target, upgraded.delta.migrations);
    check(
      "recovery.concurrent",
      `exits ${codes.join(" and ")}, every migration applied once`,
    );
  });
};

/** The generated `db:migrate` script, which production guides use. */
export const verifyDeployScript = async (
  session: Session,
  upgraded: Upgraded,
): Promise<void> => {
  const { check, stage } = session;
  await stage("recovery: db:migrate script", 2 * MINUTE, async signal => {
    const target = await rehearse(session, upgraded, "scripted", signal);
    const digest = await digestOf(target.project);
    await session.run({
      args: ["run", "db:migrate"],
      command: PROFILE.packageManager,
      cwd: join(target.project, PROFILE.appDirectory),
      env: { POSTGRES_URL: target.database.urlOf(target.name) },
      log: "scripted",
      reason: "command-failed",
      signal,
    });
    await expectDeployed(session, target, upgraded.delta.migrations);
    expectEqual(
      "upgrade-mismatch",
      "The db:migrate script wrote migration files.",
      await digestOf(target.project),
      digest,
    );
    const other = { ...target, name: DATABASE };
    expectEqual(
      "upgrade-mismatch",
      "The db:migrate script leads to another schema than db migrate.",
      await structureOf(target),
      await structureOf(other),
    );
    check(
      "recovery.script",
      "the generated db:migrate leads to the same schema and journal, without writing files",
    );
  });
};

/** Edited, lost and forgotten migration files, each on a copy of its own. */
export const verifyDrift = async (
  session: Session,
  upgraded: Upgraded,
): Promise<void> => {
  const { check, stage } = session;
  const [first = "", ...rest] = upgraded.delta.migrations;
  const last = rest.at(-1);
  await stage("recovery: migration files", 3 * MINUTE, async signal => {
    const warns = async (
      name: string,
      change: (path: string) => Promise<void>,
      words: RegExp,
    ) => {
      const target = await rehearse(session, upgraded, name, signal, DATABASE);
      const journal = await journalOf(target.database, name);
      await change(join(target.migrations, first));
      const { drift, output } = await statusOf(session, target);
      if (!drift.some(line => words.test(line) && line.includes(first))) {
        throw new VerificationError(
          "control-not-detected",
          `vitnode db status does not warn about a ${name} migration file.`,
          output.split("\n").slice(-20),
        );
      }
      expectEqual(
        "upgrade-mismatch",
        "Reading the status changed the migration history.",
        await journalOf(target.database, name),
        journal,
      );
      check(`recovery.${name}-file`, drift.join("; "));
      await expectRefusal(session, `${name}-migration-file`, async () =>
        expectDeployed(session, target, upgraded.delta.migrations),
      );
    };
    await warns(
      "modified",
      async path => appendFile(join(path, "migration.sql"), "\n-- edited\n"),
      /changed/i,
    );
    await warns(
      "missing",
      async path => rm(path, { recursive: true }),
      /missing/i,
    );

    if (last === undefined) {
      session.skip(
        "control.forgotten-migration",
        "the releases have the same schema, so there is no migration to forget",
      );

      return;
    }
    const target = await rehearse(session, upgraded, "forgotten", signal);
    await rm(join(target.migrations, last), { recursive: true });
    await runVitnode(session, target, MIGRATE);
    await expectRefusal(session, "forgotten-migration", async () =>
      expectDeployed(session, target, upgraded.delta.migrations),
    );
  });
};

/**
 * The way back: not a downgrade of the new database, but the old release, from
 * its own lockfile, on the backup.
 */
export const verifyRestore = async (
  session: Session,
  upgraded: Upgraded,
): Promise<void> => {
  const { check, registry, stage } = session;
  const { backup, before, earlier, hosting, settled } = upgraded;
  const { database } = hosting;
  const name = "restored";
  const project = join(session.work, "restored", "my-vitnode");
  const app = join(project, PROFILE.appDirectory);

  await stage("recovery: restore the backup", 10 * MINUTE, async signal => {
    await database.query(`CREATE DATABASE "${name}"`);
    await database.restore(name, backup.database);
    await mkdir(join(session.work, "restored"), { recursive: true });
    await copySources(backup.project, project);
    // The restored copy must not reach the customer's database by accident.
    await rm(join(app, ".env"));
    await registry.serve(earlier);
    await session.run({
      args: ["install", "--frozen-lockfile"],
      command: PROFILE.packageManager,
      cwd: project,
      log: "install-restored",
      reason: "install-failed",
      signal,
    });
    await verifyInstalledTree({
      candidate: earlier.candidate,
      checkoutRoot: session.root,
      directory: earlier.directory,
      expected: PROFILE.packages,
      projectRoot: project,
      temporary: session.env.TMPDIR,
    });
    await session.run({
      args: ["run", "build"],
      command: PROFILE.packageManager,
      cwd: project,
      log: "build-restored",
      reason: "build-failed",
      signal,
    });
    await expectDeployed(
      session,
      { database, log: name, name, project, signal },
      upgraded.delta.migrations.filter(
        migration => !upgraded.delta.added.includes(migration),
      ),
    );
    check(
      "recovery.reinstalled",
      `${upgraded.baseline.version} from its own lockfile, its published bytes and its own migration history`,
    );

    const site = await startCopy(session, hosting, {
      app,
      database: name,
      signal,
    });
    const facts = await observe({
      database,
      name,
      visitors: await signEverybodyIn(site, settled.phone),
      world: settled.world,
    });
    const observed = expectSame(
      "The restored site is not the one that was backed up.",
      before,
      facts,
    );
    await site.process.stop();
    const stored = async (root: string) =>
      digestTree(join(root, PROFILE.appDirectory, "storage"));
    expectEqual(
      "upgrade-mismatch",
      "The restored uploads are not the ones that were backed up.",
      await stored(project),
      await stored(backup.project),
    );
    expectEqual(
      "upgrade-mismatch",
      "Restoring touched the upgraded database.",
      await journalOf(database, DATABASE).then(rows => rows.length),
      upgraded.delta.migrations.length,
    );
    check(
      "recovery.restored",
      `the earlier release runs on the backup: ${observed}, signed in with the original accounts`,
    );
    await registry.serve();
  });
};

/** Values every installation draws for itself. */
const withoutChance = (facts: Snapshot): Snapshot => {
  const slugs = [
    ...(facts["guest.replies"] ?? "").matchAll(/"slug":"([^"]+)"/g),
  ].map(([, slug]) => slug);

  return Object.fromEntries(
    Object.entries(facts)
      .filter(([path]) => !["rows.files", "rows.passwords"].includes(path))
      // The new installation does not get the customer's own plugin.
      .filter(([path]) => !path.endsWith(".extension"))
      .map(([path, value]) => [
        path,
        slugs.reduce(
          (text, slug, index) =>
            text.replaceAll(slug, `reply-${String(index + 1)}`),
          value,
        ),
      ]),
  );
};

/**
 * The same people do the same things on a new installation of the candidate.
 * What an upgraded site shows differently is something the upgrade missed.
 */
export const compareWithFresh = async (
  session: Session,
  upgraded: Upgraded,
): Promise<void> => {
  const { check, stage } = session;
  const { hosting } = upgraded;
  const project = await createProject(
    session,
    PROFILE,
    "fresh",
    async created => followSetupGuides(session, created),
  );
  await stage("make the new project the same", MINUTE, async signal =>
    makeItTheirs(session, project, signal),
  );
  await prepareProduction(session, {
    database: hosting.database,
    name: FRESH,
    profile: PROFILE,
    project,
  });
  await stage("compare with a new installation", 4 * MINUTE, async signal => {
    const site = await startCopy(session, hosting, {
      app: join(project, PROFILE.appDirectory),
      database: FRESH,
      signal,
    });
    const { visitors, world } = await settle(session, hosting, {
      database: FRESH,
      origin: site.origin,
    });
    const facts = await observe({
      database: hosting.database,
      name: FRESH,
      visitors,
      world,
    });
    await site.process.stop();
    check(
      "fresh.same-journeys",
      expectSame(
        "The upgraded site does not act like a new installation of the candidate.",
        withoutChance(facts),
        withoutChance(upgraded.before),
      ),
    );

    for (const [what, read] of [
      ["columns", columnsOf],
      ["indexes and constraints", constraintsOf],
    ] as const) {
      const fresh = await read(hosting.database, FRESH);
      const ours = (await read(hosting.database, DATABASE)).filter(
        line => !line.includes("site_notes"),
      );
      const different = firstDifferences(fresh, ours);
      if (different.length > 0) {
        throw new VerificationError(
          "upgrade-mismatch",
          `The upgraded database and a new one have different ${what}. Left is the new one.`,
          different.slice(0, 40),
        );
      }
      check(
        `fresh.same-${what.split(" ")[0]}`,
        `${String(fresh.length)} ${what} identical`,
      );
    }
  });
};

/**
 * A later version of the customer's own plugin adds a column. Reported apart
 * from the upgrade: the change is ours, not the release's.
 */
export const verifyAdditiveChange = async (
  session: Session,
  { delta, hosting, project, settled }: Upgraded,
): Promise<void> => {
  const { check, stage } = session;
  const { database } = hosting;
  await stage("additive change in a plugin", 4 * MINUTE, async signal => {
    const target = {
      database,
      log: "additive",
      name: DATABASE,
      project,
      signal,
    };
    await extendTable(session, project, signal);
    await runVitnode(session, target, ["db", "generate", "--name", "pinned"]);
    const { pending } = await statusOf(session, target);
    await runVitnode(session, target, MIGRATE);
    const migrations = await listMigrations(project, PROFILE);
    await expectDeployed(session, target, migrations);
    expectEqual(
      "upgrade-mismatch",
      "Adding a column to a plugin's table lost its record or took another migration.",
      {
        added: migrations.length - delta.migrations.length,
        pending,
        rows: await database.query(
          `select id, title, "ownerId", pinned from site_notes`,
          DATABASE,
        ),
      },
      {
        added: 1,
        pending: 1,
        rows: [
          [
            String(settled.world.note),
            NOTE,
            String(settled.world.users.member),
            "f",
          ],
        ],
      },
    );
    check(
      "extension.additive",
      `${migrations.at(-1) ?? ""} adds a column, and the member's note has its default`,
    );
  });
};

export const rehearseRecovery = async (
  session: Session,
  upgraded: Upgraded,
): Promise<void> => {
  await verifyFailedMigration(session, upgraded);
  await verifyFailedSeed(session, upgraded);
  await verifyConcurrentDeploys(session, upgraded);
  await verifyDeployScript(session, upgraded);
  await verifyDrift(session, upgraded);
  await compareWithFresh(session, upgraded);
  await verifyRestore(session, upgraded);
  await verifyAdditiveChange(session, upgraded);
};
