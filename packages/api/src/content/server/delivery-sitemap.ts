import type { SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, asc, eq, gt, sql } from "drizzle-orm";

import type { ContentId } from "../ids";
import type { ContentLocaleRouting } from "../public-url";
import type { ContentSitemapEntry } from "../sitemap";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDeliverySitemapArgs } from "./delivery-service";
import type { ContentModel } from "./model";

import { CONTENT_ACCESS_GUEST } from "../access/server/actor";
import { contentPublicAccessCondition } from "../access/server/source";
import {
  CONTENT_SITEMAP_DEFAULT_PAGE_SIZE,
  CONTENT_SITEMAP_MAX_URLS,
} from "../const";
import { contentDeliveryPublicUrl } from "../delivery";
import { ContentDeliveryNotEnabled } from "../errors";
import { parseContentId } from "../ids";
import { splitContentFieldPath } from "../paths";
import { findContentLanguage } from "./language-resolver";
import { contentLocaleRouting } from "./locale-routing";
import { createContentParentVisibility } from "./parent-visibility";
import {
  contentTranslationPublicationColumns,
  publicationColumns,
  publishedCondition,
} from "./publication";

export interface ContentDeliverySitemapPage {
  entries: ContentSitemapEntry[];
  nextCursor: ContentId | null;
}

const noIndexColumn = (
  definition: AnyContentTypeDefinition,
  columns: Record<string, PgColumn>,
): null | PgColumn => {
  const { noIndexField } = definition.delivery.seo;
  if (noIndexField === null) return null;

  const path = splitContentFieldPath(noIndexField);
  if (!path) return columns[noIndexField] ?? null;

  const leaf = definition.advanced.leaves.find(
    entry => entry.path === noIndexField,
  );

  return leaf === undefined ? null : (columns[leaf.columnName] ?? null);
};

export const readContentDeliverySitemapPage = async <
  TDefinition extends AnyContentTypeDefinition,
>({
  args,
  c,
  model,
}: {
  args: ContentDeliverySitemapArgs;
  c: Context;
  model: ContentModel<TDefinition>;
}): Promise<ContentDeliverySitemapPage> => {
  const { columns, definition, translationColumns } = model;
  const { sitemap } = definition.delivery;

  if (!definition.delivery.enabled || !definition.publicApi.enabled) {
    throw new ContentDeliveryNotEnabled({ contentTypeId: definition.id });
  }

  // An empty page, not an error: a sitemap index enumerates every
  // delivery-enabled content type, including those that opted out.
  if (!sitemap.enabled) return { entries: [], nextCursor: null };

  const cursor =
    args.cursor === undefined
      ? null
      : parseContentId(definition.idStrategy, args.cursor);
  const limit = Math.max(
    1,
    Math.min(
      args.limit ?? CONTENT_SITEMAP_DEFAULT_PAGE_SIZE,
      CONTENT_SITEMAP_MAX_URLS,
    ),
  );
  const slugField = definition.publicApi.slugField;
  const base = publicationColumns(definition, columns);
  const exclude = noIndexColumn(definition, columns);
  const localized = definition.localization.enabled;
  // Widened, not cast - see `readDeliveryAlternatesMany`.
  const baseTable: PgTable = model.table;
  const joinedTranslations: null | PgTable = model.translationTable;

  const conditions: (SQL | undefined)[] = [
    publishedCondition(base),
    // A sitemap lists only what a guest may read, whoever asks for it.
    await contentPublicAccessCondition(c, definition, {
      actor: CONTENT_ACCESS_GUEST,
    }),
    createContentParentVisibility(c, definition, columns)?.condition,
    cursor === null ? undefined : gt(columns.id, cursor),
    // `IS DISTINCT FROM TRUE` agrees with `contentDeliveryRobots`, which reads
    // `value !== true`: a `noIndex` of `null` means `index: true`. `NULL <>
    // TRUE` is `NULL`, so `<>` would drop every record whose flag was never set
    // while its page still rendered `index: true`.
    exclude === null ? undefined : sql`${exclude} is distinct from true`,
  ];

  if (!localized) {
    const rows = await c
      .get("db")
      .select({
        itemId: columns.id,
        lastModified: columns.updatedAt,
        slug: columns[slugField],
      })
      .from(baseTable)
      .where(
        and(...conditions.filter((part): part is SQL => part !== undefined)),
      )
      .orderBy(asc(columns.id))
      .limit(limit + 1);

    return page({
      definition,
      limit,
      locale: null,
      routing: contentLocaleRouting(c),
      rows: rows.map(row => ({
        itemId: row.itemId as ContentId,
        lastModified: row.lastModified as Date,
        slug: row.slug,
      })),
    });
  }

  if (!joinedTranslations || !translationColumns) {
    return { entries: [], nextCursor: null };
  }

  // A locale this install does not serve has no sitemap: a crawler asking for
  // it gets a valid empty document rather than an error.
  const language = await findContentLanguage(
    c,
    args.locale ?? definition.localization.defaultLocale,
  );
  if (!language?.isEnabled) return { entries: [], nextCursor: null };

  const translation = contentTranslationPublicationColumns(
    definition,
    translationColumns,
  );
  const slugColumn: PgColumn =
    definition.delivery.slugScope === "localized"
      ? translationColumns[slugField]
      : columns[slugField];

  const rows = await c
    .get("db")
    .select({
      itemId: columns.id,
      // The later of the two halves, as both are rendered into the page.
      // `.mapWith` is load-bearing: a raw `sql` fragment has no column mapper,
      // so the driver would parse a naive UTC `timestamp` as local time and put
      // every localized `lastmod` out by the server's offset.
      lastModified:
        sql<Date>`greatest(${columns.updatedAt}, ${translationColumns.updatedAt})`.mapWith(
          columns.updatedAt,
        ),
      slug: slugColumn,
    })
    .from(baseTable)
    .innerJoin(
      joinedTranslations,
      and(
        eq(translationColumns.itemId, columns.id),
        eq(translationColumns.languageId, language.id),
      ),
    )
    .where(
      and(
        ...conditions.filter((part): part is SQL => part !== undefined),
        publishedCondition(translation),
      ),
    )
    .orderBy(asc(columns.id))
    .limit(limit + 1);

  return page({
    definition,
    limit,
    locale: language.locale,
    routing: contentLocaleRouting(c),
    rows: rows.map(row => ({
      itemId: row.itemId as ContentId,
      // Some drivers return `greatest()` as a string, and a crawler rejects a
      // sitemap with an "Invalid Date" `lastmod`.
      lastModified:
        row.lastModified instanceof Date
          ? row.lastModified
          : new Date(String(row.lastModified)),
      slug: row.slug,
    })),
  });
};

/**
 * Turns one page of rows into entries and a cursor. `limit + 1` are fetched and
 * the extra one dropped, so a next page needs no second `COUNT`.
 */
const page = ({
  definition,
  limit,
  locale,
  routing,
  rows,
}: {
  definition: AnyContentTypeDefinition;
  limit: number;
  locale: null | string;
  routing: ContentLocaleRouting;
  rows: readonly { itemId: ContentId; lastModified: Date; slug: unknown }[];
}): ContentDeliverySitemapPage => {
  const visible = rows.slice(0, limit);
  const { sitemap } = definition.delivery;
  const entries: ContentSitemapEntry[] = [];

  for (const row of visible) {
    const url = contentDeliveryPublicUrl({
      definition,
      locale,
      routing,
      slug: typeof row.slug === "string" ? row.slug : "",
    });
    // No buildable path, no sitemap line. The row still advances the cursor,
    // which is why that comes from `visible` rather than from `entries`.
    if (url === null) continue;

    entries.push({
      changeFrequency: sitemap.changeFrequency,
      itemId: row.itemId,
      lastModified: row.lastModified,
      locale,
      ...(url.origin === undefined ? {} : { origin: url.origin }),
      path: url.pathname,
      priority: sitemap.priority,
    });
  }

  return {
    entries,
    nextCursor: rows.length > limit ? (visible.at(-1)?.itemId ?? null) : null,
  };
};
