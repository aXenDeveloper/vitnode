import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import type { Profile } from "./profiles.ts";
import type { DisposablePostgres } from "./runtime/postgres.ts";
import type { Session } from "./session.ts";

import { VerificationError } from "./errors.ts";
import { listMigrations } from "./project.ts";
import { MINUTE } from "./session.ts";

/** A hash over every file of the migration folder, names included. */
export const digestMigrations = async (
  project: string,
  profile: Profile,
): Promise<string> => {
  const directory = join(project, profile.appDirectory, "migrations");
  const digest = createHash("sha256");
  const files = (
    await readdir(directory, { recursive: true, withFileTypes: true })
  )
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .sort();
  for (const file of files) {
    digest.update(`${file.slice(directory.length)}\0`);
    digest.update(await readFile(file));
  }

  return digest.digest("hex");
};

export interface MigrationStatus {
  applied: number;
  /** Warnings about changed or missing files, which exit with 0. */
  drift: string[];
  output: string;
  pending: number;
}

/** Runs the installed CLI in the app that owns the schema. */
export const vitnode = async (
  session: Session,
  {
    args,
    databaseUrl,
    log,
    profile,
    project,
    signal,
    tolerant = false,
  }: {
    args: string[];
    databaseUrl: string;
    log: string;
    profile: Profile;
    project: string;
    signal: AbortSignal;
    /** Return a non-zero exit instead of failing the run. */
    tolerant?: boolean;
  },
): Promise<{ code: number; output: string }> => {
  const cwd = join(project, profile.appDirectory);

  // The command itself, as a package script runs it: pnpm's is a shell script.
  return session.run({
    args,
    command: join(cwd, "node_modules/.bin/vitnode"),
    cwd,
    env: { POSTGRES_URL: databaseUrl },
    log,
    ...(tolerant ? {} : { reason: "command-failed" as const }),
    signal,
  });
};

/** `vitnode db status`, read for its content: a warning also exits with 0. */
export const migrationStatus = async (
  session: Session,
  options: Omit<Parameters<typeof vitnode>[1], "args" | "tolerant">,
): Promise<MigrationStatus> => {
  const { output } = await vitnode(session, {
    ...options,
    args: ["db", "status"],
  });
  const count = (label: string) => {
    const value = new RegExp(`^\\s*${label}\\s+(\\d+)\\s*$`, "m").exec(
      output,
    )?.[1];
    if (value === undefined) {
      throw new VerificationError(
        "command-failed",
        `vitnode db status printed no "${label}" count.`,
        output.split("\n").slice(-20),
      );
    }

    return Number(value);
  };

  return {
    applied: count("Applied"),
    drift: output
      .split("\n")
      .map(line => line.trim())
      .filter(line => /\b(?:changed on disk|missing from)\b/.test(line)),
    output,
    pending: count("Pending"),
  };
};

/**
 * The deployment a guide describes, without any dev boot before it: write the
 * migration files, build, then apply only what was committed.
 */
export const prepareProduction = async (
  session: Session,
  {
    database,
    name,
    profile,
    project,
  }: {
    database: DisposablePostgres;
    /** The database to create and migrate. */
    name: string;
    profile: Profile;
    project: string;
  },
): Promise<void> => {
  const { check, stage } = session;
  const databaseUrl = database.urlOf(name);
  const common = { databaseUrl, log: "production", profile, project };

  await stage("build for production", 8 * MINUTE, async signal => {
    // Next to the build: neither touches what the other writes.
    await Promise.all([
      session.run({
        args: ["run", "build"],
        command: profile.packageManager,
        cwd: project,
        env: { POSTGRES_URL: databaseUrl },
        log: "build-app",
        reason: "build-failed",
        signal,
      }),
      vitnode(session, {
        ...common,
        args: ["db", "generate", "--name", "init"],
        signal,
      }),
    ]);
    const migrations = await listMigrations(project, profile);
    if (migrations.length !== 1) {
      throw new VerificationError(
        "command-failed",
        `Expected one initial migration, found ${String(migrations.length)}.`,
      );
    }
    check("production.build", `built, with migration ${migrations.join(", ")}`);
  });

  await stage("deploy migrations", 2 * MINUTE, async signal => {
    await database.query(`CREATE DATABASE "${name}"`);
    const before = await digestMigrations(project, profile);
    await vitnode(session, {
      ...common,
      args: ["db", "migrate", "--yes"],
      signal,
    });
    const status = await migrationStatus(session, { ...common, signal });
    const after = await digestMigrations(project, profile);
    if (status.pending !== 0 || status.drift.length > 0 || before !== after) {
      throw new VerificationError(
        "command-failed",
        "Deploying the migrations left the database or the files in another state.",
        [`${String(status.pending)} pending`, ...status.drift],
      );
    }
    check(
      "production.migrated",
      `${String(status.applied)} applied, 0 pending, migration files unchanged`,
    );
  });
};
