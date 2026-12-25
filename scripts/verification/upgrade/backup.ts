import { createHash } from "node:crypto";
import { cp, mkdir, readdir, readFile, stat } from "node:fs/promises";
import { basename, join, relative } from "node:path";

import type { Session } from "../session.ts";
import type { Hosting } from "./site.ts";

import { VerificationError } from "../errors.ts";
import { PROFILE } from "./customer.ts";
import { DATA_FOLDERS } from "./site.ts";

/** Written by an install or a build, so a restore writes them again. */
const REBUILT = new Set([".output", ".turbo", "dist", "node_modules"]);

export interface Backup {
  /** `pg_dump` in the custom format. */
  database: string;
  /** Source, lockfile, migrations, `.env` and the uploaded files. */
  project: string;
}

/** Every file below `root` with a hash of its content. */
export const digestTree = async (
  root: string,
): Promise<Record<string, string>> => {
  const files = (await readdir(root, { recursive: true, withFileTypes: true }))
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name))
    .sort();

  return Object.fromEntries(
    await Promise.all(
      files.map(async file => [
        relative(root, file),
        createHash("sha256")
          .update(await readFile(file))
          .digest("hex"),
      ]),
    ),
  ) as Record<string, string>;
};

/** Copies a project without what an install and a build write again. */
export const copySources = async (from: string, to: string): Promise<void> => {
  await cp(from, to, {
    filter: source => !REBUILT.has(basename(source)),
    recursive: true,
    verbatimSymlinks: true,
  });
};

/**
 * Taken while the site is stopped, so the database and the files belong
 * together. It stays in the private work folder: it holds password hashes.
 */
export const takeBackup = async (
  session: Session,
  { database }: Hosting,
  { name, project }: { name: string; project: string },
): Promise<Backup> => {
  const folder = join(session.work, "backup");
  await mkdir(folder);
  const backup: Backup = {
    database: join(folder, "database.dump"),
    project: join(folder, "project"),
  };
  await database.dump(name, backup.database);
  await copySources(project, backup.project);

  // A backup nobody looked into is a hope.
  const app = PROFILE.appDirectory;
  const uploads = Object.keys(await digestTree(join(backup.project, app)))
    .filter(file => DATA_FOLDERS.includes(file.split("/")[0]))
    .filter(file => file.startsWith("storage/"));
  if (uploads.length === 0) {
    throw new VerificationError(
      "command-failed",
      "The backup holds no uploaded file.",
    );
  }
  session.check(
    "backup.taken",
    `database ${String((await stat(backup.database)).size)} bytes, project with ${String(uploads.length)} private uploads, .env and migrations`,
  );

  return backup;
};
