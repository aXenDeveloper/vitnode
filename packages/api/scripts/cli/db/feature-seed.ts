import { existsSync } from "node:fs";
import { appendFile, readFile } from "node:fs/promises";
import { join } from "node:path";

const SEED_FILE = join("src", "generated", "features-seed.gen.json");

/**
 * Ends new migrations with the starting rows (`seed`) of the app's own
 * features: each `INSERT` goes into the migration that creates its table, so
 * it runs once, in every environment.
 */
export const appendFeatureSeeds = async ({
  folders,
  migrationsFolder,
  root,
}: {
  /** The migrations just generated; older ones are never touched. */
  folders: readonly string[];
  migrationsFolder: string;
  root: string;
}): Promise<void> => {
  const seedFile = join(root, SEED_FILE);
  if (folders.length === 0 || !existsSync(seedFile)) return;
  const seeds = Object.entries(
    JSON.parse(await readFile(seedFile, "utf8")) as Record<string, string>,
  );

  await Promise.all(
    folders.map(async folder => {
      const file = join(migrationsFolder, folder, "migration.sql");
      if (!existsSync(file)) return;
      const migration = await readFile(file, "utf8");
      const inserts = seeds.flatMap(([table, insert]) =>
        migration.includes(`CREATE TABLE "${table}" (`) ? [insert] : [],
      );
      if (inserts.length === 0) return;

      await appendFile(
        file,
        inserts.map(insert => `--> statement-breakpoint\n${insert}\n`).join(""),
      );
    }),
  );
};
