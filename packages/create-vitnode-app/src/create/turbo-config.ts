import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

interface TurboConfig {
  tasks: Record<string, undefined | { dependsOn?: string[] }>;
}

/**
 * What every `dev` task of a generated monorepo waits for, so the root script
 * can be a single `turbo dev`:
 *
 * - `^build:plugins` - the plugins a package depends on are built before it
 *   starts, as the app imports their `dist`.
 * - `<owner>#db:prepare` - the database bootstrap of the one package that owns
 *   the schema (the API, or the single app that mounts it).
 *
 * Naming the owner's task, rather than a bare `db:prepare`, is what makes it
 * one sequence point for the whole workspace. A bare name only gates the
 * package that declares the script, and Turbo starts each persistent task as
 * soon as its own dependencies are done - the web app of a split deployment
 * would start while the API was still migrating.
 */
export const devDependsOn = (databaseOwner: string): string[] => [
  "^build:plugins",
  `${databaseOwner}#db:prepare`,
];

/** Writes `devDependsOn` into the `turbo.json` copied from the template. */
export const gateDevOnDatabase = async ({
  databaseOwner,
  root,
}: {
  databaseOwner: string;
  root: string;
}): Promise<void> => {
  const path = join(root, "turbo.json");
  const config = JSON.parse(await readFile(path, "utf8")) as TurboConfig;

  config.tasks.dev = {
    ...config.tasks.dev,
    dependsOn: devDependsOn(databaseOwner),
  };

  await writeFile(path, `${JSON.stringify(config, null, 2)}\n`);
};
