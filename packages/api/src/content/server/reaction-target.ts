import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, asc, eq, inArray } from "drizzle-orm";

import type {
  ReactionHistoricalTarget,
  ReactionTargetAccess,
  ReactionTargetDefinition,
  ReactionTargetPreview,
} from "../../lib/reactions/targets";
import type { ContentId } from "../ids";
import type { AnyContentModel } from "./model";
import type { ContentSearchContext } from "./search-document";
import type { ContentDatabase } from "./service";

import { core_search_index } from "../../database/search";
import { contentI18nKeys } from "../admin/labels";
import { contentIdKey, contentIdsOf, parseContentId } from "../ids";
import { contentSearchContextSource } from "../search";
import { contentDefinitionOf } from "./model";
import { contentUrlOf, reportTitleOf } from "./report-target";
import { toAuthorIds } from "./search-document";
import { contextIdOf, loadContentSearchContexts } from "./search-related";
import { isContentBaseRowPublic } from "./visibility";

const PREVIEW_TITLE_LENGTH = 200;

/**
 * The ids among `ids` the visitor can read publicly, as the public API decides
 * it: published, visible and inside scopes they may read. A localized type is
 * read in `locale` (the default locale when omitted), so a record published
 * only in another language counts as readable there. Server-only.
 */
export const readablePublicContentIds = async (
  c: Context,
  model: AnyContentModel,
  ids: ContentId[],
  locale?: string,
): Promise<Set<string>> => {
  const service = model.publicService?.(c);
  if (!service || ids.length === 0) return new Set();

  if (service.findReadableIds) {
    const readable = await service.findReadableIds(ids, { locale });

    return new Set(readable.map(contentIdKey));
  }

  // Third-party services may implement only the original single-row reader.
  const found = await Promise.all(
    ids.map(async id =>
      (await service.findById(id as never, { locale, select: [] })) ? id : null,
    ),
  );

  return new Set(found.flatMap(id => (id === null ? [] : [contentIdKey(id)])));
};

const authorColumnOf = (model: AnyContentModel): PgColumn | undefined => {
  const definition = contentDefinitionOf(model);
  const field =
    definition.search.authorField ?? definition.publicWrite.ownerField;

  return field ? (model.columns as Record<string, PgColumn>)[field] : undefined;
};

const readAuthors = async (
  c: Context,
  model: AnyContentModel,
  ids: ContentId[],
): Promise<Map<string, null | number>> => {
  const columns = model.columns as Record<string, PgColumn>;
  const column = authorColumnOf(model);
  if (!column || ids.length === 0) return new Map();

  const table: PgTable = model.table;
  const rows = await c
    .get("db")
    .select({ id: columns.id, value: column })
    .from(table)
    .where(inArray(columns.id, ids));

  return new Map(
    rows.map(row => [
      contentIdKey(row.id as ContentId),
      toAuthorIds(row.value).at(0) ?? null,
    ]),
  );
};

/**
 * Author and state from the records' own rows, whoever may read them, so a
 * private forum answers too. The rows stay as they are until `tx` ends: one
 * deleted meanwhile would leave its reactions behind.
 */
const readHistoricalTargets = async (
  tx: ContentDatabase,
  model: AnyContentModel,
  ids: ContentId[],
): Promise<Map<string, ReactionHistoricalTarget>> => {
  if (ids.length === 0) return new Map();
  const definition = contentDefinitionOf(model);
  const columns = model.columns as Record<string, PgColumn>;
  const author = authorColumnOf(model);
  const table: PgTable = model.table;
  const rows = await tx
    .select({
      id: columns.id,
      ...(author ? { author } : {}),
      ...(definition.publication.enabled
        ? { publishedAt: columns.publishedAt, status: columns.status }
        : {}),
      ...(definition.thread.enabled ? { deletedAt: columns.deletedAt } : {}),
    })
    .from(table)
    .where(inArray(columns.id, ids))
    .orderBy(asc(columns.id))
    .for("share");

  const stateOf = (
    row: (typeof rows)[number],
  ): ReactionHistoricalTarget["state"] => {
    if ("deletedAt" in row && row.deletedAt !== null) return "deleted";
    // Hidden records count: hiding one keeps its reactions and their points.
    if (definition.publication.enabled && !isContentBaseRowPublic(row)) {
      return "unpublished";
    }

    return "available";
  };

  return new Map(
    rows.map(row => [
      contentIdKey(row.id as ContentId),
      {
        authorId:
          "author" in row ? (toAuthorIds(row.author).at(0) ?? null) : null,
        state: stateOf(row),
      },
    ]),
  );
};

const cut = (value: string): string => {
  const text = value.replace(/\s+/g, " ").trim();

  return text.length > PREVIEW_TITLE_LENGTH
    ? `${text.slice(0, PREVIEW_TITLE_LENGTH - 1).trimEnd()}…`
    : text;
};

/** Title and link of records that are not in the search index, from their own row. */
const recordPreviews = async (
  c: Context,
  model: AnyContentModel,
  ids: string[],
  label: string,
): Promise<Map<string, ReactionTargetPreview>> => {
  const result = new Map<string, ReactionTargetPreview>();
  const definition = contentDefinitionOf(model);
  const columns = model.columns as Record<string, PgColumn>;
  const slugColumn = definition.publicApi.enabled
    ? columns[definition.publicApi.slugField]
    : undefined;
  const titleField =
    definition.reports.titleField ?? definition.admin.titleField;
  const titleColumn = titleField ? columns[titleField] : undefined;
  const source = contentSearchContextSource(definition);
  const contextColumn = source ? columns[source.field] : undefined;
  const parsed = contentIdsOf(definition.idStrategy, ids);
  if (!slugColumn || parsed.length === 0) return result;

  const table: PgTable = model.table;
  const rows = await c
    .get("db")
    .select({
      id: columns.id,
      slug: slugColumn,
      ...(titleColumn ? { title: titleColumn } : {}),
      ...(contextColumn ? { context: contextColumn } : {}),
    })
    .from(table)
    .where(inArray(columns.id, parsed));
  const contexts =
    source && contextColumn
      ? await loadContentSearchContexts(
          c,
          definition,
          rows.map(row => ({
            [source.field]: "context" in row ? row.context : null,
          })),
        )
      : new Map<string, ContentSearchContext>();
  const contextOfRow = (
    row: (typeof rows)[number],
  ): ReactionTargetPreview["context"] => {
    if (!source || !("context" in row)) return undefined;
    const contextId = contextIdOf(source, row.context);
    const context =
      contextId === null ? undefined : contexts.get(contentIdKey(contextId));

    return context?.isPublic
      ? { title: cut(context.title), url: context.url }
      : undefined;
  };

  for (const row of rows) {
    const url = contentUrlOf(c, definition, { locale: null, slug: row.slug });
    if (!url) continue;
    const title =
      reportTitleOf("title" in row ? row.title : null) ??
      (typeof row.slug === "string" ? row.slug : "");
    const context = contextOfRow(row);
    result.set(contentIdKey(row.id as ContentId), {
      ...(context ? { context } : {}),
      label,
      title: cut(title),
      url,
    });
  }

  return result;
};

const contextOf = (
  metadata: Record<string, unknown>,
): ReactionTargetPreview["context"] => {
  const { context } = metadata;
  if (typeof context !== "object" || context === null) return undefined;
  const { title, url } = context as Record<string, unknown>;
  if (typeof title !== "string" || title === "") return undefined;

  return { title: cut(title), url: typeof url === "string" ? url : null };
};

const searchPreviews = async (
  c: Context,
  itemType: string,
  ids: string[],
  label: string,
): Promise<Map<string, ReactionTargetPreview>> => {
  const result = new Map<string, ReactionTargetPreview>();
  const rows = await c
    .get("db")
    .select({
      itemId: core_search_index.itemId,
      languageCode: core_search_index.languageCode,
      metadata: core_search_index.metadata,
      title: core_search_index.title,
      url: core_search_index.url,
    })
    .from(core_search_index)
    .where(
      and(
        eq(core_search_index.itemType, itemType),
        inArray(core_search_index.itemId, ids),
      ),
    );
  const language = c.get("user")?.language ?? "";

  // The viewer's locale, then a neutral entry, then the first translation.
  const preferred = new Map<string, (typeof rows)[number]>();
  for (const row of rows) {
    if (!row.url) continue;
    const current = preferred.get(row.itemId);
    if (
      !current ||
      (current.languageCode !== language &&
        (row.languageCode === language ||
          (row.languageCode === "" && current.languageCode !== "")))
    ) {
      preferred.set(row.itemId, row);
    }
  }

  for (const id of ids) {
    const row = preferred.get(id);
    if (!row?.url) continue;

    const context = contextOf(row.metadata);
    result.set(id, {
      ...(context ? { context } : {}),
      label,
      title: cut(row.title),
      url: row.url,
    });
  }

  return result;
};

/**
 * The reaction target of a content type with `reactions`: a member may react
 * to what the public API would show them, and the record's author (the search
 * author field, or the public write owner) collects the reputation.
 */
export const contentReactionTarget = (
  model: AnyContentModel,
  pluginId: string,
): ReactionTargetDefinition => {
  const definition = contentDefinitionOf(model);

  return {
    access: async (c, { ids }) => {
      const parsed = contentIdsOf(definition.idStrategy, ids);
      const [readable, authors] = await Promise.all([
        readablePublicContentIds(c, model, parsed),
        readAuthors(c, model, parsed),
      ]);

      const result = new Map<string, ReactionTargetAccess>();
      for (const id of parsed) {
        const key = contentIdKey(id);
        if (!readable.has(key)) continue;
        result.set(key, { authorId: authors.get(key) ?? null, canRead: true });
      }

      return result;
    },
    historical: async (_c, tx, { ids }) =>
      await readHistoricalTargets(
        tx,
        model,
        contentIdsOf(definition.idStrategy, ids),
      ),
    parseId: value => {
      const id = parseContentId(definition.idStrategy, value);

      return id === null ? null : contentIdKey(id);
    },
    preview: async (c, { ids }) => {
      if (ids.length === 0) return new Map();
      const label = contentI18nKeys(definition, pluginId).label;
      const result = definition.search.enabled
        ? await searchPreviews(c, definition.id, ids, label)
        : new Map<string, ReactionTargetPreview>();

      const missing = ids.filter(id => !result.has(id));
      for (const [id, preview] of await recordPreviews(
        c,
        model,
        missing,
        label,
      )) {
        result.set(id, preview);
      }

      return result;
    },
    reputation: definition.reactions.reputation,
    type: definition.id,
  };
};
