import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, count, inArray } from "drizzle-orm";

import type { SearchHit } from "@/models/search";

import { contentPublicAccessCondition } from "@/content/access/server/source";
import { type ContentId, parseContentIdOf } from "@/content/ids";
import { type RichTextMedia, richTextMediaOf } from "@/content/rich-text/media";
import {
  type AnyContentModel,
  contentDefinitionOf,
} from "@/content/server/model";
import {
  publicationColumns,
  publishedCondition,
} from "@/content/server/publication";
import { contentThreadTarget } from "@/content/server/thread-access";
import { readContentViewCounts } from "@/content/server/views";

export interface SearchPreview {
  media: RichTextMedia[];
  replies?: number;
  views?: number;
}

const replyCounts = async (
  c: Context,
  model: AnyContentModel,
  ids: ContentId[],
) => {
  const definition = contentDefinitionOf(model);
  const columns = model.columns as Record<string, PgColumn>;
  const root = columns[definition.thread.rootField];
  const rows = await c
    .get("db")
    .select({ root, replies: count() })
    .from(model.table)
    .where(
      and(
        inArray(root, ids),
        publishedCondition(publicationColumns(definition, columns)),
        await contentPublicAccessCondition(c, definition),
      ),
    )
    .groupBy(root);
  return new Map(rows.map(row => [String(row.root), row.replies]));
};

const previewImages = (row: Record<string, unknown>, fields: string[]) => {
  const media: RichTextMedia[] = [];
  for (const field of fields) {
    for (const asset of richTextMediaOf(row[field], { limit: 12 })) {
      if (asset.kind === "image") media.push(asset);
      if (media.length === 4) return media;
    }
  }
  return media;
};

/** Batch preview reads by type. Only public, searchable rich text goes through
 * the viewer's public projection, so signed image URLs stay out of the index. */
export const readSearchPreviews = async (
  c: Context,
  hits: SearchHit[],
  locale?: string,
) => {
  const previews = new Map<SearchHit, SearchPreview>();
  if (!hits.length) return previews;
  const models = c.get("core")?.contentModels ?? [];
  const byType = Map.groupBy(
    hits.filter(hit => hit.isPublic && !hit.isHidden),
    hit => hit.itemType,
  );
  const requested = models.filter(({ model }) =>
    byType.has(contentDefinitionOf(model).id),
  );
  await Promise.all(
    requested.map(async ({ model, pluginId }) => {
      const definition = contentDefinitionOf(model);
      if (!definition.search.enabled || !definition.publicApi.enabled) return;
      const published = new Set<string>(definition.publicApi.fields);
      const fields = definition.search.contentFields.filter(
        name =>
          definition.fields[name]?.kind === "richText" && published.has(name),
      );
      if (!fields.length) return;

      // Several indexed languages can point to the same record. Read it once
      // for this viewer, then attach the preview to each matching result.
      const byId = Map.groupBy(
        byType.get(definition.id)?.filter(hit => hit.pluginId === pluginId) ??
          [],
        hit => parseContentIdOf(definition, hit.itemId),
      );
      const ids = [...byId.keys()].filter(id => id !== null);
      if (!ids.length) return;
      const service = model.publicService?.(c);
      if (!service?.findManyByIds) return;
      const rows: Record<string, unknown>[] = await service.findManyByIds(ids, {
        locale,
        select: ["id", ...fields],
      });
      if (!rows.length) return;
      const visible = new Map<ContentId, Record<string, unknown>>();
      for (const row of rows) {
        const id = parseContentIdOf(definition, row.id);
        if (id !== null && byId.has(id)) visible.set(id, row);
      }
      if (!visible.size) return;
      const thread =
        definition.views.enabled &&
        definition.search.context?.kind === "container" &&
        models.find(entry => {
          const child = contentDefinitionOf(entry.model);
          return (
            child.publicApi.enabled &&
            contentThreadTarget(child)?.id === definition.id
          );
        });
      const itemIds = thread && [...visible.keys()];
      const stats =
        thread &&
        itemIds &&
        (await Promise.all([
          replyCounts(c, thread.model, itemIds),
          readContentViewCounts(c.get("db"), {
            contentTypeId: definition.id,
            itemIds,
          }),
        ]));
      for (const [id, row] of visible) {
        const media = previewImages(row, fields);
        if (!stats && !media.length) continue;
        const key = String(id);
        const preview = stats
          ? {
              media,
              replies: stats[0].get(key) ?? 0,
              views: stats[1].get(key) ?? 0,
            }
          : { media };
        for (const hit of byId.get(id) ?? []) previews.set(hit, preview);
      }
    }),
  );
  return previews;
};

export const withSearchPreviews = async (
  c: Context,
  hits: SearchHit[],
  locale?: string,
) => {
  const previews = await readSearchPreviews(c, hits, locale);
  return hits.map(hit => ({ ...hit, preview: previews.get(hit) }));
};
