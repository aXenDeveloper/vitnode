import type { CommandContext, OutputOptions } from "../context";

import { isAnalyticsDay } from "../../../src/lib/analytics/range";
import {
  EXIT_CODE,
  rootCauseMessage,
  RuntimeError,
  UserError,
} from "../errors";
import { requireDatabaseProject } from "../project/project";
import { plural } from "../ui/format";

export interface AnalyticsRebuildOptions extends OutputOptions {
  from?: string;
  to?: string;
}

interface RebuildInput {
  from?: string;
  onProgress: (progress: { built: number; total: number }) => void;
  to?: string;
}

/** What the command needs from the project's database - injectable. */
export interface AnalyticsDatabase {
  close: () => Promise<void>;
  rebuild: (input: RebuildInput) => Promise<{ built: number }>;
}

const openAnalyticsDatabase = async (
  root: string,
): Promise<AnalyticsDatabase> => {
  const { generateAppRegistries } = await import("../plugins/registries");
  await generateAppRegistries(root);
  const [{ getConfig }, { rebuildAnalytics }] = await Promise.all([
    import("../../get-config"),
    import("../../../src/lib/analytics/refresh"),
  ]);
  const { dbProvider: db } = await getConfig({
    baseDir: root,
    type: "api.config",
  });

  return {
    close: async () => {
      const client = db.$client as {
        end?: (options: { timeout: number }) => Promise<void>;
      };
      await client.end?.({ timeout: 5 });
    },
    rebuild: async input => await rebuildAnalytics(db, input),
  };
};

const assertDay = (flag: string, value: string | undefined) => {
  if (value === undefined || isAnalyticsDay(value)) return;

  throw new UserError(`${flag} is not a day: ${value}`, {
    hint: "Use YYYY-MM-DD in UTC, such as 2026-10-01.",
  });
};

/**
 * `vitnode analytics rebuild`: counts the daily, weekly and monthly active
 * members again from the stored member days, until nothing is left.
 */
export const runAnalyticsRebuildCommand = async (
  context: CommandContext,
  { from, to }: AnalyticsRebuildOptions,
  {
    open = openAnalyticsDatabase,
  }: { open?: typeof openAnalyticsDatabase } = {},
): Promise<number> => {
  const { ui } = context;
  assertDay("--from", from);
  assertDay("--to", to);
  if (from !== undefined && to !== undefined && from > to) {
    throw new UserError(`--from ${from} is later than --to ${to}.`);
  }

  ui.header("Analytics");
  const { root } = requireDatabaseProject(context.cwd);
  const database = await open(root);
  try {
    const { built } = await database
      .rebuild({
        from,
        onProgress: ({ built, total }) => {
          ui.note(`${String(built)} of ${plural(total, "day")}`);
        },
        to,
      })
      .catch((error: unknown) => {
        throw new RuntimeError("Could not rebuild the analytics totals.", {
          cause: error,
          details: [rootCauseMessage(error)],
          hint: "Is the database running, and are its migrations applied? Check with vitnode db status.",
        });
      });
    ui.success(
      built === 0
        ? "No finished, collected days to rebuild."
        : `Rebuilt ${plural(built, "day")}.`,
    );
    ui.line();

    return EXIT_CODE.ok;
  } finally {
    await database.close();
  }
};
