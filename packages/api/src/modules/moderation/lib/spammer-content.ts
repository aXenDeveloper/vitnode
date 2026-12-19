import type { SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, asc, count, eq, isNull } from "drizzle-orm";

import type { ContentId } from "@/content/ids";
import type { AnyContentModel } from "@/content/server/model";

import { contentIdKey } from "@/content/ids";
import { contentDefinitionOf } from "@/content/server/model";
import { visibilityAction } from "@/content/server/report-target";

/** Records hidden per query while a spammer's content is cleared. */
const HIDE_BATCH = 100;

interface HidableSource {
  columns: Record<string, PgColumn>;
  model: AnyContentModel;
  pluginId: string;
  table: PgTable;
  where: SQL | undefined;
}

/**
 * Every content type a member writes through the public API and that can be
 * hidden, with the condition for their records that are still on show.
 */
const hidableSources = (c: Context, userId: number): HidableSource[] =>
  (c.get("core")?.contentModels ?? []).flatMap(({ model, pluginId }) => {
    const definition = contentDefinitionOf(model);
    const owner = definition.publicWrite.ownerField;
    if (!definition.publicWrite.enabled || !definition.visibility.enabled) {
      return [];
    }
    const columns = model.columns as Record<string, PgColumn>;
    const ownerColumn = owner === null ? undefined : columns[owner];
    if (!ownerColumn || !columns.hiddenAt) return [];

    const conditions = [
      eq(ownerColumn, userId),
      isNull(columns.hiddenAt),
      ...(columns.deletedAt ? [isNull(columns.deletedAt)] : []),
      // Already off the site, and hiding it would be a write the bin refuses.
      ...(columns.trashedAt ? [isNull(columns.trashedAt)] : []),
      ...(columns.status ? [eq(columns.status, "published")] : []),
    ];

    return [
      {
        columns,
        model,
        pluginId,
        table: model.table,
        where: and(...conditions),
      },
    ];
  });

/** How many published records of a member are still on show. Server-only. */
export const countSpammerContent = async (
  c: Context,
  userId: number,
): Promise<number> => {
  const counts = await Promise.all(
    hidableSources(c, userId).map(async source => {
      const [row] = await c
        .get("db")
        .select({ value: count() })
        .from(source.table)
        .where(source.where);

      return row?.value ?? 0;
    }),
  );

  return counts.reduce((total, value) => total + value, 0);
};

/**
 * Hides every published record a member wrote, through the same visibility
 * path as a moderator's hide - revisions, search, caches and events
 * included - so each one can be unhidden again. Returns how many it hid.
 * Server-only.
 */
export const hideSpammerContent = async (
  c: Context,
  { actorUserId, userId }: { actorUserId: number; userId: number },
): Promise<number> => {
  let hidden = 0;
  for (const source of hidableSources(c, userId)) {
    const { run } = visibilityAction(source.model, source.pluginId, "hide");
    const skipped = new Set<string>();

    for (;;) {
      const rows = (await c
        .get("db")
        .select({ id: source.columns.id })
        .from(source.table)
        .where(source.where)
        .orderBy(asc(source.columns.id))
        .limit(HIDE_BATCH + skipped.size)) as { id: ContentId }[];
      const batch = rows.filter(row => !skipped.has(contentIdKey(row.id)));
      if (batch.length === 0) break;

      for (const row of batch) {
        const targetId = contentIdKey(row.id);
        const outcome = await c
          .get("db")
          .transaction(async tx => await run(c, { actorUserId, targetId, tx }));
        if (outcome?.changed) {
          hidden += 1;
          await outcome.effects();
        } else {
          // Not hidden (gone, or refused): never pick it again in this run.
          skipped.add(targetId);
        }
      }
    }
  }

  return hidden;
};
