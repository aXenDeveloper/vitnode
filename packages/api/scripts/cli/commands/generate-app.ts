import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";

import type { CommandContext } from "../context";
import type { GenerateCommonOptions } from "./generate";

import { UserError } from "../errors";
import { parseAppSpec, planAppSpec } from "../generate/app-spec";
import { finish, start } from "./generate";

const readSpec = (file: string): string => {
  try {
    const stat = statSync(file);
    if (!stat.isFile() || stat.size > 256 * 1024) {
      throw new UserError("Use a regular spec file no larger than 256 KiB.");
    }

    return readFileSync(file, "utf8");
  } catch (cause) {
    if (cause instanceof UserError) throw cause;

    throw new UserError(`Could not read the app spec at ${file}.`, { cause });
  }
};

/** Validate and plan all entities before the generator writes a single file. */
export async function runGenerateAppCommand(
  context: CommandContext,
  options: GenerateCommonOptions & { from?: string },
): Promise<number> {
  if (!options.from) {
    throw new UserError(
      "Choose module, route, service or resource, or pass --from app.yaml.",
    );
  }

  const spec = parseAppSpec(readSpec(resolve(context.cwd, options.from)));
  const ctx = await start(context, "Generate from an app spec", options);
  const resources = planAppSpec(ctx, spec);

  return finish(context, ctx, options, ui => {
    for (const resource of resources) {
      ui.note(`${resource.contentTypeId} → ${resource.tableName}`);
    }
    ui.note(
      "Run vitnode build in the plugin, then vitnode db generate in the database app. Review the migration before vitnode db migrate.",
    );
  });
}
