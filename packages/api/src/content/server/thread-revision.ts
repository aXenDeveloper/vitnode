import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, count, eq, sql } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentPublicHiddenAccess } from "./hidden-list";
import type { ContentModel } from "./model";

import { contentPublicListCondition } from "./hidden-list";
import { CONTENT_THREAD_MAX_NODES } from "./thread";

/**
 * A compact change detector for one reader's visible replies. A new row
 * version in PostgreSQL has a different xmin even for same-millisecond edits.
 * Combining the id and row version catches a replacement at equal counts,
 * without fetching bodies, allocating per-reply keys or relying on a Worker
 * and its socket hub sharing a cache. Never used to authorize reads.
 *
 * A partial fingerprint is unsafe. When more rows would be needed than a
 * single response can contain, stop and let the client reconcile normally.
 */
export const threadRevision = async <T extends AnyContentTypeDefinition>(
  c: Context,
  model: ContentModel<T>,
  root: ContentId,
  hiddenAccess: ContentPublicHiddenAccess | undefined,
): Promise<string | undefined> => {
  const columns = model.columns as Record<string, PgColumn>;
  const table: PgTable = model.table;
  const db = c.get("db");
  const visible = db
    .select({
      rowVersion: sql<string>`${columns.id}::text || ':' || xmin::text`.as(
        "row_version",
      ),
    })
    .from(table)
    .where(
      and(
        eq(columns[model.definition.thread.rootField], root),
        contentPublicListCondition(
          { columns, definition: model.definition },
          hiddenAccess,
        ),
      ),
    )
    .limit(CONTENT_THREAD_MAX_NODES + 1)
    .as("visible");
  const [stamp] = await db
    .select({
      size: count(),
      revision: sql<string>`md5(count(*)::text || ':' || coalesce(sum(hashtextextended(${visible.rowVersion}, 0)), 0)::text)`,
    })
    .from(visible);

  return stamp && stamp.size <= CONTENT_THREAD_MAX_NODES
    ? stamp.revision
    : undefined;
};
