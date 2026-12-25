import { appendFile, cp, readFile } from "node:fs/promises";
import { join } from "node:path";

import type { DisposablePostgres } from "../runtime/postgres.ts";
import type { Session } from "../session.ts";

import { expectEqual, readSchema } from "../checks.ts";
import { VerificationError } from "../errors.ts";
import {
  digestMigrations,
  type MigrationStatus,
  migrationStatus,
  vitnode,
} from "../production.ts";
import { listMigrations } from "../project.ts";
import { PROFILE } from "./customer.ts";

/** Where a `vitnode` command runs, and on which database. */
export interface Target {
  database: DisposablePostgres;
  log: string;
  name: string;
  project: string;
  signal: AbortSignal;
}

export const runVitnode = async (
  session: Session,
  { database, log, name, project, signal }: Target,
  args: string[],
  tolerant = false,
): Promise<{ code: number; output: string }> =>
  vitnode(session, {
    args,
    databaseUrl: database.urlOf(name),
    log,
    profile: PROFILE,
    project,
    signal,
    tolerant,
  });

export const statusOf = async (
  session: Session,
  { database, log, name, project, signal }: Target,
): Promise<MigrationStatus> =>
  migrationStatus(session, {
    databaseUrl: database.urlOf(name),
    log,
    profile: PROFILE,
    project,
    signal,
  });

/** Ordered names and hashes of what the database says was applied. */
export const journalOf = async (
  database: DisposablePostgres,
  name: string,
): Promise<string[]> => (await readSchema(database, name)).journal;

/** How many rows every table has, to see what a second run adds. */
export const countRows = async (
  database: DisposablePostgres,
  name: string,
): Promise<Record<string, number>> => {
  const tables = await database.query(
    `select table_name,
            (xpath('/row/c/text()', query_to_xml(
              format('select count(*) as c from public.%I', table_name),
              false, true, '')))[1]::text
       from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
      order by table_name`,
    name,
  );

  return Object.fromEntries(
    tables.map(([table, count]) => [table, Number(count)]),
  );
};

/** Every column with its type, to name what two databases disagree on. */
export const columnsOf = async (
  database: DisposablePostgres,
  name: string,
): Promise<string[]> =>
  (
    await database.query(
      `select table_name, column_name, data_type, is_nullable,
              coalesce(column_default, '')
         from information_schema.columns where table_schema = 'public'
        order by 1, 2`,
      name,
    )
  ).map(row => row.join(" "));

/** Indexes and constraints, by definition. */
export const constraintsOf = async (
  database: DisposablePostgres,
  name: string,
): Promise<string[]> =>
  (
    await database.query(
      `select indexdef from pg_indexes where schemaname = 'public'
       union all
       select conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid)
         from pg_constraint where connamespace = 'public'::regnamespace
       order by 1`,
      name,
    )
  ).map(([line]) => line);

/**
 * Whether the database holds exactly the committed migrations. A deployment
 * that forgot one also reports nothing pending, so this asks for the names the
 * preparation wrote, not for a zero.
 */
export const expectDeployed = async (
  session: Session,
  target: Target,
  expected: readonly string[],
): Promise<MigrationStatus> => {
  const status = await statusOf(session, target);
  expectEqual(
    "upgrade-mismatch",
    "The database does not hold exactly the prepared migrations.",
    {
      applied: (await journalOf(target.database, target.name)).map(
        row => row.split(" ")[0],
      ),
      drift: status.drift,
      onDisk: await listMigrations(target.project, PROFILE),
      pending: status.pending,
    },
    { applied: expected, drift: [], onDisk: expected, pending: 0 },
  );

  return status;
};

export interface Delta {
  added: string[];
  /** Guides that asked for a line in the generated migration. */
  guides: string[];
  migrations: string[];
  statements: number;
}

/** What the preparation added, kept as evidence before anything runs it. */
export const readDelta = async (
  session: Session,
  project: string,
  before: readonly string[],
): Promise<Delta> => {
  const migrations = await listMigrations(project, PROFILE);
  const added = migrations.filter(name => !before.includes(name));
  const lost = before.filter(name => !migrations.includes(name));
  if (lost.length > 0) {
    throw new VerificationError(
      "upgrade-mismatch",
      "Generating a migration removed one that was already applied.",
      lost,
    );
  }
  const guides = await addDocumentedLines(project, added);
  const folder = join(project, PROFILE.appDirectory, "migrations");
  let statements = 0;
  for (const name of added) {
    const sql = await readFile(join(folder, name, "migration.sql"), "utf8");
    statements += sql
      .split("--> statement-breakpoint")
      .filter(statement => statement.trim() !== "").length;
    await cp(
      join(folder, name, "migration.sql"),
      join(session.artifacts, "migrations", `${name}.sql`),
      { recursive: true },
    );
  }
  if (added.length > 0) session.evidence.push("migrations");

  return { added, guides, migrations, statements };
};

/**
 * What the guides tell an existing site to add to the migration it generates,
 * before applying it. By the statement that makes it necessary, so a release
 * without that change gets no extra line.
 */
const DOCUMENTED_LINES = [
  {
    add: `UPDATE "core_roles" SET "allowUploadFiles" = true WHERE "guest" = false;`,
    guide: "docs/ui/editor#choose-what-members-may-upload",
    when: `ALTER TABLE "core_roles" ALTER COLUMN "allowUploadFiles" SET DEFAULT true`,
  },
];

/** Follows them, and names the guides it followed. */
const addDocumentedLines = async (
  project: string,
  added: readonly string[],
): Promise<string[]> => {
  const followed: string[] = [];
  for (const name of added) {
    const path = join(
      project,
      PROFILE.appDirectory,
      "migrations",
      name,
      "migration.sql",
    );
    const sql = await readFile(path, "utf8");
    for (const { add, guide, when } of DOCUMENTED_LINES) {
      if (!sql.includes(when)) continue;
      await appendFile(path, `--> statement-breakpoint\n${add}\n`);
      followed.push(guide);
    }
  }

  return followed;
};

export const digestOf = async (project: string): Promise<string> =>
  digestMigrations(project, PROFILE);
