import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { ContentPublicAttribution } from "../public-attribution";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";
import type { ContentAttributionTable } from "./types";

import {
  contentAttributionKey,
  hasHistoricalAttribution,
} from "../attribution-key";
import { ContentEngineError } from "../errors";
import { contentIdKey, parseContentId } from "../ids";
import { findContentModel } from "./model";

type AttributionTable = ContentAttributionTable<
  AnyContentTypeDefinition["idStrategy"]
>;

const publicAttributionOf = ({
  name,
  state,
}: {
  name: null | string;
  state: string;
}): ContentPublicAttribution | null => {
  switch (state) {
    case "anonymous":
    case "deleted":
    case "unknown":
      return { type: state };
    case "guest":
      return name === null ? null : { name, type: "guest" };
    default:
      return null;
  }
};

/**
 * The `<field>Attribution` half of each public row, for the people fields that
 * opted in. One query for the whole page, and none when every row has an
 * account.
 *
 * The caller's rows say which ones to ask about; the join decides. It answers
 * only for a record whose account is empty right now, so a person the page
 * could not resolve, or an account assigned a moment ago, never reveals a name.
 */
export const loadContentPublicAttributions = async (
  c: Context,
  definition: AnyContentTypeDefinition,
  people: readonly string[],
  rows: readonly Record<string, unknown>[],
): Promise<Record<string, ContentPublicAttribution | null>[]> => {
  const fields = people.filter(name =>
    hasHistoricalAttribution(definition.fields[name]),
  );
  if (fields.length === 0) return rows.map(() => ({}));

  const idOf = (row: Record<string, unknown>) =>
    parseContentId(definition.idStrategy, row.id);
  const wanted = new Map<string, ContentId>();
  for (const row of rows) {
    const id = idOf(row);
    if (id !== null && fields.some(name => row[name] === null)) {
      wanted.set(contentIdKey(id), id);
    }
  }

  const model = findContentModel(
    c.get("core")?.contentModels ?? [],
    definition.id,
  )?.model;
  const attributions = model?.provenanceTables.attributions;
  const found = new Map<string, ContentPublicAttribution | null>();
  if (model && attributions && wanted.size > 0) {
    const columns = model.columns as Record<string, PgColumn>;
    const table: PgTable = model.table;
    const stored = await c
      .get("db")
      .select({
        field: attributions.field,
        itemId: attributions.itemId,
        name: attributions.name,
        state: attributions.state,
      })
      .from(attributions)
      .innerJoin(table, eq(columns.id, attributions.itemId))
      .where(
        and(
          inArray(attributions.itemId, [...wanted.values()]),
          or(
            ...fields.map(name =>
              and(eq(attributions.field, name), isNull(columns[name])),
            ),
          ),
        ),
      );
    for (const row of stored) {
      found.set(
        `${contentIdKey(row.itemId)}:${row.field}`,
        publicAttributionOf(row),
      );
    }
  }

  return rows.map(row => {
    const id = idOf(row);

    return Object.fromEntries(
      fields.map(name => [
        contentAttributionKey(name),
        id !== null && row[name] === null
          ? (found.get(`${contentIdKey(id)}:${name}`) ?? null)
          : null,
      ]),
    );
  });
};

/**
 * Builds the step that ends an attribution once its record gets an account.
 * Every write path that can set a user field runs it in the write's own
 * transaction, so deleting that account later can't bring the name back.
 * An anonymized record stays marked as such.
 *
 * @throws {ContentEngineError} When the definition has attributions but the
 * service was built without their table.
 */
export const createContentAttributionWithdrawal = (
  definition: AnyContentTypeDefinition,
  table: AttributionTable | null | undefined,
) => {
  const fields = definition.provenance.attributions?.fields ?? [];
  if (fields.length === 0) {
    return async (): Promise<void> => await Promise.resolve();
  }
  if (!table) {
    throw new ContentEngineError(
      "This content type has a field with `historicalAttribution: true`, so its services need the attributions table. Use the model's service factories.",
      { contentTypeId: definition.id },
    );
  }

  return async (
    tx: ContentDatabase,
    itemId: ContentId,
    {
      changed,
      row,
    }: { changed: readonly string[]; row: Record<string, unknown> },
  ): Promise<void> => {
    const edited = new Set(changed);
    const linked = fields.filter(
      name => edited.has(name) && typeof row[name] === "number",
    );
    if (linked.length === 0) return;

    await tx
      .update(table)
      .set({
        name: null,
        revision: sql`${table.revision} + 1`,
        state: "withdrawn",
      })
      .where(
        and(
          eq(table.itemId, itemId),
          inArray(table.field, linked),
          ne(table.state, "withdrawn"),
        ),
      );
  };
};
