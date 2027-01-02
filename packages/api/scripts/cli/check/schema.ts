import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, relative } from "node:path";

import type { Project } from "../project/project";
import type { Ui } from "../ui/ui";

import { createSilentUi } from "../context";
import { createDatabaseServices, explain } from "../db/database";
import { prepareDevelopmentDatabase } from "../db/prepare";
import { CliError } from "../errors";
import { featureFolders } from "../feature/folders";
import { withQuietOutput } from "../ui/capture-output";
import { toDisplayPath } from "../ui/format";
import { checkFolder } from "./server";
import { changedSource, modifiedAt } from "./sources";

/** The migrations and features there are: what is deleted leaves no newer file. */
const foldersOf = (root: string): string => {
  const migrations = join(root, "migrations");

  return [
    ...(existsSync(migrations) ? readdirSync(migrations).sort() : []),
    ...[...featureFolders(root).keys()].sort(),
  ].join("\n");
};

/**
 * Makes sure the migrations cover the tables in the code. In development the
 * missing one is generated and applied, as `vitnode db:prepare` does. Resolves
 * with what it wrote, as paths. What drizzle-kit can't tell counts as covered.
 *
 * @throws {CliError} When somebody has to act first, because the app would ask
 * for columns the database lacks.
 */
export const prepareSchema = async (
  { drizzleConfig, hasApi, root }: Project,
  { isProduction, ui }: { isProduction: boolean; ui: Ui },
): Promise<string[]> => {
  if (drizzleConfig === null || !hasApi) return [];
  // Asking drizzle-kit takes seconds, and nothing changed since the last answer.
  const marker = join(checkFolder(root), "schema");
  const checkedAt = modifiedAt(marker);
  if (
    checkedAt !== null &&
    readFileSync(marker, "utf8") === foldersOf(root) &&
    changedSource(root, checkedAt, { migrations: true }) === null
  ) {
    return [];
  }

  const services = createDatabaseServices(root);
  const planned = await withQuietOutput(false, async () =>
    explain(services, ["generate", "--explain", "--output", "json"]),
  ).catch(() => null);
  if (planned === null) return [];
  if (planned.status === "missing_hints" && !ui.interactive) {
    throw new CliError(
      "validation",
      "drizzle-kit can't tell whether the changed column or table is a new one or renamed.",
      {
        code: "check.schema_decision",
        hint: "Run vitnode db generate --renamed old=new, or --replaced to drop the old one with what it holds. Then run this again.",
      },
    );
  }
  const isCovered =
    planned.status !== "missing_hints" &&
    (planned.status !== "ok" || (planned.statements?.length ?? 0) === 0);
  if (!isCovered && isProduction) {
    throw new CliError(
      "validation",
      "The tables in the code have no migration yet.",
      {
        code: "check.migration_missing",
        hint: "Make one with vitnode db generate in development.",
      },
    );
  }

  const written: string[] = [];
  if (!isCovered) {
    rmSync(marker, { force: true });
    const prepare = async () =>
      prepareDevelopmentDatabase(
        ui.interactive ? ui : createSilentUi(ui.verbose),
        services,
        planned,
      );
    const { generated } = ui.interactive
      ? await prepare()
      : await withQuietOutput(ui.verbose, prepare);
    const { migrationsFolder } = await services.drizzleConfig();
    written.push(
      ...generated.map(folder =>
        toDisplayPath(relative(root, join(migrationsFolder, folder))),
      ),
    );
  }
  writeFileSync(marker, foldersOf(root));

  return written;
};
