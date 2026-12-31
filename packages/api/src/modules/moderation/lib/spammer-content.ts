import type { SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, asc, count, eq, isNull, or } from "drizzle-orm";

import type { ContentId } from "@/content/ids";
import type { AnyContentModel } from "@/content/server/model";

import { contentIdKey } from "@/content/ids";
import { contentDefinitionOf } from "@/content/server/model";
import { visibilityAction } from "@/content/server/report-target";
import { core_moderation_sanctions as sanctions } from "@/database/warnings";

/** Records hidden per query while a spammer's content is cleared. */
const HIDE_BATCH = 100;

interface HidableSource {
  columns: Record<string, PgColumn>;
  model: AnyContentModel;
  pluginId: string;
  table: PgTable;
  /** Their published records: still on show, or hidden by the member. */
  toHide: SQL | undefined;
  /** Their published records that are still on show. */
  visible: SQL | undefined;
}

/**
 * Every content type a member writes through the public API and that can be
 * hidden, with the conditions for their records.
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

    const published = and(
      eq(ownerColumn, userId),
      ...(columns.deletedAt ? [isNull(columns.deletedAt)] : []),
      ...(columns.status ? [eq(columns.status, "published")] : []),
    );
    const onShow = isNull(columns.hiddenAt);

    return [
      {
        columns,
        model,
        pluginId,
        table: model.table,
        toHide: and(published, or(onShow, eq(columns.hiddenBy, userId))),
        visible: and(published, onShow),
      },
    ];
  });

/** Whether any content type a member writes can be hidden. Server-only. */
export const hasHidableContent = (c: Context, userId: number): boolean =>
  hidableSources(c, userId).length > 0;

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
        .where(source.visible);

      return row?.value ?? 0;
    }),
  );

  return counts.reduce((total, value) => total + value, 0);
};

/**
 * Hides every published record a member wrote, through the same visibility
 * path as a moderator's hide - revisions, search, caches and events
 * included - so a moderator can unhide each one again. A record the member hid
 * themselves is taken over too, or they could bring it back once they may post.
 * Returns how many left the site. Server-only.
 */
export const hideSpammerContent = async (
  c: Context,
  {
    actorUserId,
    userId,
    sanctionId,
  }: {
    actorUserId: number;
    userId: number;
    sanctionId?: number | undefined;
  },
): Promise<number> => {
  let hidden = 0;
  for (const source of hidableSources(c, userId)) {
    const { run } = visibilityAction(source.model, source.pluginId, "hide");
    const skipped = new Set<string>();

    for (;;) {
      if (sanctionId !== undefined) {
        const [active] = await c
          .get("db")
          .select({ id: sanctions.id })
          .from(sanctions)
          .where(
            and(
              eq(sanctions.id, sanctionId),
              eq(sanctions.userId, userId),
              isNull(sanctions.revokedAt),
            ),
          );
        if (!active) return hidden;
      }
      const rows = (await c
        .get("db")
        .select({ hiddenAt: source.columns.hiddenAt, id: source.columns.id })
        .from(source.table)
        .where(source.toHide)
        .orderBy(asc(source.columns.id))
        .limit(HIDE_BATCH + skipped.size)) as {
        hiddenAt: Date | null;
        id: ContentId;
      }[];
      const batch = rows.filter(row => !skipped.has(contentIdKey(row.id)));
      if (batch.length === 0) break;

      for (const row of batch) {
        const targetId = contentIdKey(row.id);
        const outcome = await c
          .get("db")
          .transaction(async tx => await run(c, { actorUserId, targetId, tx }));
        if (outcome?.changed) {
          if (row.hiddenAt === null) hidden += 1;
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
