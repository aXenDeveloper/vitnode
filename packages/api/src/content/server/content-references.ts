import type { Context } from "hono";

import { and, eq } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { ContentReference } from "../reference-query";
import type { AnyContentModel } from "./model";

import { parseContentId } from "../ids";
import { contentCollectionTableColumns } from "./advanced-tables";
import { contentDefinitionOf } from "./model";

/** A registered model and a fixed, server-owned subset of its public fields. */
export interface ContentReferenceTarget {
  model: AnyContentModel;
  select: readonly string[];
}

export interface ExpandedContentReference extends ContentReference {
  fields: Record<string, unknown>;
}

const maxReferences = 500;

/**
 * Build a per-request, one-hop reference reader. Never pass client-selected
 * models or projections. Reads use the public service for both endpoints.
 *
 * @example
 * const links = createContentReferences(c, [
 *   { model: article, select: ["title", "slug"] },
 *   { model: question, select: ["title", "slug"] },
 * ], locale);
 * await links.outgoing({ targetType: "news.article", targetKey: "1" }, "related");
 */
export const createContentReferences = (
  c: Context,
  targets: readonly ContentReferenceTarget[],
  locale?: string,
) => {
  const sources = new Map<string, ContentReferenceTarget>();
  for (const target of targets) {
    const definition = contentDefinitionOf(target.model);
    if (sources.has(definition.id))
      throw new TypeError("Duplicate reference target.");
    if (
      !target.model.publicService ||
      !definition.publicApi.fields.includes("id")
    )
      throw new TypeError("A reference target must expose a public id.");
    if (
      target.select.some(
        name =>
          name.includes(".") || !definition.publicApi.fields.includes(name),
      )
    )
      throw new TypeError("Select public top-level fields only.");
    sources.set(definition.id, target);
  }

  const expand = async (links: readonly ContentReference[]) => {
    if (links.length > maxReferences)
      throw new RangeError("Too many references.");
    const batches = new Map<string, Set<ContentId>>();
    for (const { targetType, targetKey } of links) {
      const target = sources.get(targetType);
      if (!target) continue;
      const id = parseContentId(
        contentDefinitionOf(target.model).idStrategy,
        targetKey,
      );
      if (id === null || String(id) !== targetKey) continue;
      const batch = batches.get(targetType) ?? new Set<ContentId>();
      batch.add(id);
      batches.set(targetType, batch);
    }
    if (batches.size > 16) throw new RangeError("Too many target types.");
    const index = new Map<string, Map<string, ExpandedContentReference>>();
    const jobs = [...batches];
    const worker = async () => {
      for (let job = jobs.pop(); job; job = jobs.pop()) {
        const [targetType, ids] = job;
        const source = sources.get(targetType);
        const batch = source?.model.publicService?.(c).findManyByIds;
        if (!batch || !source) continue;
        const rows: unknown[] = await batch([...ids], {
          locale,
          select: ["id", ...source.select],
        });
        const found = new Map<string, ExpandedContentReference>();
        index.set(targetType, found);
        for (const value of rows) {
          const row = value as Record<string, unknown>;
          const targetKey = String(row.id);
          found.set(targetKey, {
            targetType,
            targetKey,
            fields: Object.fromEntries(
              source.select
                .filter(name => Object.hasOwn(row, name))
                .map(name => [name, row[name]]),
            ),
          });
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, worker));
    return links.flatMap(link => {
      const row = index.get(link.targetType)?.get(link.targetKey);
      return row ? [row] : [];
    });
  };

  const tableFor = (sourceType: string, field: string) => {
    const source = sources.get(sourceType);
    if (!source) return null;
    const type = contentDefinitionOf(source.model);
    const descriptor = type.fields[field];
    if (descriptor?.kind !== "repeatable" || !descriptor.contentReference)
      throw new TypeError("Expected a content reference field.");
    const table = source.model.advancedTables.repeatables[field];
    const columns = contentCollectionTableColumns(table);
    return { type, table, columns };
  };

  const outgoing = async (source: ContentReference, field: string) => {
    const binding = tableFor(source.targetType, field);
    if (!binding || !(await expand([source])).length) return [];
    const { type, table, columns } = binding;
    const id = parseContentId(type.idStrategy, source.targetKey);
    if (id === null) return [];
    const links = await c
      .get("db")
      .select({ targetKey: columns.targetKey, targetType: columns.targetType })
      .from(table)
      .where(eq(columns.itemId, id))
      .orderBy(columns.position)
      .limit(maxReferences);
    return await expand(links as ContentReference[]);
  };

  /** Preview incoming public references from a configured type and field. */
  const backlinks = async (
    target: ContentReference,
    sourceType: string,
    field: string,
  ) => {
    const binding = tableFor(sourceType, field);
    if (!binding || !(await expand([target])).length) return [];
    const { table, columns } = binding;
    const links = await c
      .get("db")
      .select({ id: columns.itemId })
      .from(table)
      .where(
        and(
          eq(columns.targetType, target.targetType),
          eq(columns.targetKey, target.targetKey),
        ),
      )
      .orderBy(columns.itemId)
      .limit(maxReferences);
    return await expand(
      links.map(row => ({ targetType: sourceType, targetKey: String(row.id) })),
    );
  };

  return { expand, outgoing, backlinks };
};
