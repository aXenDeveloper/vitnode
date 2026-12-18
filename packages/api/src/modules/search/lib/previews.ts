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

interface Preview {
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

/** Batch preview reads by type. Only public, searchable rich text goes through
 * the viewer's public projection, so signed image URLs stay out of the index. */
export const withSearchPreviews = async (
  c: Context,
  hits: SearchHit[],
  locale?: string,
) => {
  const models = c.get("core")?.contentModels ?? [];
  const previews = new Map<SearchHit, Preview>();
  await Promise.all(
    models.map(async ({ model, pluginId }) => {
      const definition = contentDefinitionOf(model);
      if (!definition.search.enabled || !definition.publicApi.enabled) return;
      const matches = hits.filter(
        hit =>
          hit.isPublic &&
          !hit.isHidden &&
          hit.itemType === definition.id &&
          hit.pluginId === pluginId,
      );
      if (!matches.length) return;
      const fields = definition.search.contentFields.filter(
        name =>
          definition.fields[name]?.kind === "richText" &&
          definition.publicApi.fields.includes(name),
      );
      const service = model.publicService?.(c);
      if (!fields.length || !service?.findManyByIds) return;

      const ids = matches
        .map(hit => parseContentIdOf(definition, hit.itemId))
        .filter(id => id !== null);
      if (!ids.length) return;
      const rows: Record<string, unknown>[] = await service.findManyByIds(ids, {
        locale,
        select: ["id", ...fields],
      });
      const byId = new Map(rows.map(row => [String(row.id), row]));
      const visible = ids.filter(id => byId.has(String(id)));
      if (!visible.length) return;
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
      const stats =
        thread &&
        (await Promise.all([
          replyCounts(c, thread.model, visible),
          readContentViewCounts(c.get("db"), {
            contentTypeId: definition.id,
            itemIds: visible,
          }),
        ]));
      for (const hit of matches) {
        const key = String(hit.itemId);
        const row = byId.get(key);
        if (!row) continue;
        const media = fields
          .flatMap(name => richTextMediaOf(row[name], { limit: 12 }))
          .filter(asset => asset.kind === "image")
          .slice(0, 4);
        if (stats)
          previews.set(hit, {
            media,
            replies: stats[0].get(key) ?? 0,
            views: stats[1].get(key) ?? 0,
          });
        else if (media.length) previews.set(hit, { media });
      }
    }),
  );
  return hits.map(hit => ({ ...hit, preview: previews.get(hit) }));
};
