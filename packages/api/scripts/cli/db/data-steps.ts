import {
  appendFileSync,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { join } from "node:path";

interface DataStep {
  /** For the person who reviews the migration, in the file and in the terminal. */
  reason: string;
  sql: string;
  /** The generated statement that makes the step necessary. */
  when: string;
}

/**
 * Changes to existing rows that a schema change of VitNode needs. drizzle-kit
 * compares schemas, so the migration it writes in an app never has them.
 */
const DATA_STEPS: readonly DataStep[] = [
  {
    reason:
      "Lets members keep uploading images: older versions stored this switch as off and ignored it.",
    sql: `UPDATE "core_roles" SET "allowUploadFiles" = true WHERE "guest" = false;`,
    when: `ALTER TABLE "core_roles" ALTER COLUMN "allowUploadFiles" SET DEFAULT true;`,
  },
];

/** Folder names under the migrations folder, sorted. */
export const listMigrationFolders = (folder: string): string[] =>
  existsSync(folder)
    ? readdirSync(folder)
        .filter(entry => statSync(join(folder, entry)).isDirectory())
        .sort()
    : [];

/**
 * Adds the data steps to migrations drizzle-kit has just written, and returns
 * why. Pass new folders only: an applied migration must never change.
 */
export const addDataSteps = (
  migrationsFolder: string,
  created: readonly string[],
): string[] =>
  created.flatMap(name => {
    const file = join(migrationsFolder, name, "migration.sql");
    if (!existsSync(file)) return [];

    const generated = readFileSync(file, "utf8");
    const steps = DATA_STEPS.filter(({ when }) => generated.includes(when));
    for (const { reason, sql } of steps) {
      appendFileSync(file, `--> statement-breakpoint\n-- ${reason}\n${sql}\n`);
    }

    return steps.map(({ reason }) => reason);
  });
