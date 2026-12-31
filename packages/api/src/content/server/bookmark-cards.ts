import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, inArray, sql } from "drizzle-orm";

import type { ContentBookmarkCard, ContentBookmarkType } from "../bookmarks";
import type { ContentFileDescriptor } from "../files";
import type { ContentId } from "../ids";
import type { RegisteredContentModel } from "./model";

import { core_search_index } from "../../database/search";
import { contentI18nKeys } from "../admin/labels";
import { contentIdKey, parseContentId } from "../ids";
import { normalizeContentLocale } from "../locale";
import { contentSearchTemplateUrl } from "../search";
import { listAllMemberBookmarks } from "./bookmarks";
import { contentLocaleRouting } from "./locale-routing";
import { contentDefinitionOf, findContentModel } from "./model";
import { contentUrlOf } from "./report-target";
import { toAuthorIds } from "./search-document";

/** Longest excerpt a card shows, in characters. */
export const CONTENT_BOOKMARK_EXCERPT_LENGTH = 180;

/** Longest title a card shows, in characters. */
const TITLE_LENGTH = 200;

/** One bookmark to show, before access is checked. */
export interface ContentBookmarkTarget {
  contentTypeId: string;
  itemId: string;
  savedAt: Date;
}

/** The registered content types with `bookmarks`, in registration order. */
export const bookmarkableContentModels = (
  c: Context,
): RegisteredContentModel[] =>
  (c.get("core")?.contentModels ?? []).filter(
    entry => contentDefinitionOf(entry.model).bookmarks.enabled,
  );

/** The model of one bookmarkable type, or `undefined` (unknown, disabled or uninstalled). */
export const bookmarkableContentModel = (
  c: Context,
  contentTypeId: string,
): RegisteredContentModel | undefined => {
  const entry = findContentModel(
    c.get("core")?.contentModels ?? [],
    contentTypeId,
  );

  return entry && contentDefinitionOf(entry.model).bookmarks.enabled
    ? entry
    : undefined;
};

/** The list's filters: every bookmarkable type with its noun's i18n key. */
export const contentBookmarkTypes = (c: Context): ContentBookmarkType[] =>
  bookmarkableContentModels(c).map(({ model, pluginId }) => {
    const definition = contentDefinitionOf(model);

    return {
      contentTypeId: definition.id,
      label: contentI18nKeys(definition, pluginId).label,
      pluginId,
    };
  });

const cut = (value: string, length: number): string => {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= length) return text;
  const slice = text.slice(0, length - 1);
  const space = slice.lastIndexOf(" ");

  return `${(space > length / 2 ? slice.slice(0, space) : slice).trimEnd()}…`;
};

const imageOf = (value: unknown): ContentBookmarkCard["image"] => {
  if (typeof value !== "object" || value === null) return null;
  const file = value as Partial<ContentFileDescriptor>;
  if (
    file.restricted ||
    typeof file.url !== "string" ||
    file.url === "" ||
    !file.mimeType?.startsWith("image/")
  ) {
    return null;
  }

  return {
    height: file.height ?? null,
    url: file.url,
    width: file.width ?? null,
  };
};

/**
 * The first author of each record, read off the column the content type
 * names its author by (`search.authorField`, else the public write owner),
 * for records already known to be readable. Never selects anything else.
 */
const readAuthors = async (
  c: Context,
  entry: RegisteredContentModel,
  ids: ContentId[],
): Promise<Map<string, number>> => {
  const definition = contentDefinitionOf(entry.model);
  const field =
    (definition.search.enabled ? definition.search.authorField : null) ??
    definition.publicWrite.ownerField;
  const columns = entry.model.columns as Record<string, PgColumn>;
  const column = field ? columns[field] : undefined;
  if (!column || ids.length === 0) return new Map();

  const table: PgTable = entry.model.table;
  const rows = await c
    .get("db")
    .select({ id: columns.id, value: column })
    .from(table)
    .where(inArray(columns.id, ids));
  const authors = new Map<string, number>();
  for (const row of rows) {
    const author = toAuthorIds(row.value).at(0);
    if (author !== undefined)
      authors.set(contentIdKey(row.id as ContentId), author);
  }

  return authors;
};

/** What the search index holds about one readable record. */
interface IndexedCardText {
  /** The first author the index recorded, if any. */
  authorId: null | number;
  /** The start of the indexed text, uncut. */
  text: string;
}

/**
 * The start of each record's indexed text and its first author, from the
 * search index, which holds only public fields: a bounded `left()` of the
 * text, never the record's body. The served language's document first, then
 * the language-neutral one. Only for records already known to be readable.
 */
const readIndexedText = async (
  c: Context,
  contentTypeId: string,
  locales: Map<string, string>,
): Promise<Map<string, IndexedCardText>> => {
  if (locales.size === 0) return new Map();
  const rows = await c
    .get("db")
    .select({
      authorIds: core_search_index.authorIds,
      content: sql<string>`left(${core_search_index.content}, ${CONTENT_BOOKMARK_EXCERPT_LENGTH * 3})`,
      itemId: core_search_index.itemId,
      languageCode: core_search_index.languageCode,
    })
    .from(core_search_index)
    .where(
      and(
        eq(core_search_index.itemType, contentTypeId),
        inArray(core_search_index.itemId, [...locales.keys()]),
      ),
    );
  const found = new Map<string, IndexedCardText & { exact: boolean }>();
  for (const row of rows) {
    const wanted = locales.get(row.itemId) ?? "";
    const exact =
      normalizeContentLocale(row.languageCode) ===
      normalizeContentLocale(wanted);
    if (!exact && row.languageCode !== "") continue;
    if (found.get(row.itemId)?.exact) continue;
    found.set(row.itemId, {
      authorId: row.authorIds.at(0) ?? null,
      exact,
      text: row.content,
    });
  }

  return found;
};

/** The excerpt of a card: the indexed text without a leading copy of the title. */
const excerptOf = (text: string | undefined, title: string): null | string => {
  if (!text) return null;
  const flat = text.replace(/\s+/g, " ").trim();
  const heading = title.replace(/\s+/g, " ").trim();
  const body = flat.startsWith(heading)
    ? flat.slice(heading.length).trimStart()
    : flat;
  const excerpt = cut(body, CONTENT_BOOKMARK_EXCERPT_LENGTH);

  return excerpt === "" ? null : excerpt;
};

/**
 * Resolves bookmarks into cards for the signed-in viewer, one batch per
 * content type: only records the public API lets them read right now -
 * published, visible, inside every scope they may read (a forum, each of an
 * article's categories), parents not hidden - in `locale` with the type's own
 * fallback. Selects the id, slug, title and thumbnail only; the excerpt is a
 * bounded slice of the search index. A record that is missing, unreadable,
 * of an uninstalled type or without a working link has no card, and nothing
 * about it leaves this function. Server-only.
 *
 * @returns Cards keyed by `contentTypeId:itemId`.
 */
export const resolveContentBookmarkCards = async (
  c: Context,
  targets: readonly ContentBookmarkTarget[],
  { locale }: { locale?: string },
): Promise<Map<string, ContentBookmarkCard>> => {
  const cards = new Map<string, ContentBookmarkCard>();
  const byType = Map.groupBy(targets, target => target.contentTypeId);
  const routing = contentLocaleRouting(c);

  await Promise.all(
    [...byType].map(async ([contentTypeId, group]) => {
      const entry = bookmarkableContentModel(c, contentTypeId);
      if (!entry) return;
      const definition = contentDefinitionOf(entry.model);
      const { bookmarks, publicApi } = definition;
      if (!bookmarks.enabled || !publicApi.enabled) return;
      const service = entry.model.publicService?.(c);
      if (!service?.findManyByIds) return;

      const ids = new Map<string, ContentId>();
      for (const target of group) {
        const id = parseContentId(definition.idStrategy, target.itemId);
        if (id !== null) ids.set(contentIdKey(id), id);
      }
      if (ids.size === 0) return;

      const slugField = publicApi.slugField;
      const select = [
        "id",
        slugField,
        bookmarks.titleField,
        ...(bookmarks.imageField ? [bookmarks.imageField] : []),
      ];
      const rows: Record<string, unknown>[] = await service.findManyByIds(
        [...ids.values()] as never[],
        { locale, select },
      );
      const readable = new Map<string, Record<string, unknown>>();
      for (const row of rows) {
        const id = parseContentId(definition.idStrategy, row.id);
        if (id !== null && ids.has(contentIdKey(id))) {
          readable.set(contentIdKey(id), row);
        }
      }
      if (readable.size === 0) return;

      const servedLocale = (row: Record<string, unknown>): null | string =>
        definition.localization.enabled && typeof row.locale === "string"
          ? row.locale
          : null;
      const [authors, indexed] = await Promise.all([
        readAuthors(
          c,
          entry,
          [...readable.keys()].flatMap(key => {
            const id = ids.get(key);

            return id === undefined ? [] : [id];
          }),
        ),
        definition.search.enabled
          ? readIndexedText(
              c,
              definition.id,
              new Map(
                [...readable].map(([key, row]) => [
                  key,
                  servedLocale(row) ?? "",
                ]),
              ),
            )
          : new Map<string, IndexedCardText>(),
      ]);
      const label = contentI18nKeys(definition, entry.pluginId).label;

      for (const target of group) {
        const id = parseContentId(definition.idStrategy, target.itemId);
        if (id === null) continue;
        const key = contentIdKey(id);
        const row = readable.get(key);
        if (!row) continue;
        const slug = row[slugField];
        const served = servedLocale(row);
        // The viewer's language in the link, as the type's own lists do: a
        // fallback translation is read under the reader's locale.
        const linkLocale = definition.localization.enabled
          ? (locale ?? served)
          : null;
        const url =
          typeof slug !== "string" || slug === ""
            ? null
            : bookmarks.pathTemplate
              ? contentSearchTemplateUrl({
                  pathTemplate: bookmarks.pathTemplate,
                  routing,
                  slug,
                })
              : contentUrlOf(c, definition, { locale: linkLocale, slug });
        const title = row[bookmarks.titleField];
        if (!url || typeof title !== "string" || title.trim() === "") {
          continue;
        }

        cards.set(`${definition.id}:${key}`, {
          authorId: authors.get(key) ?? indexed.get(key)?.authorId ?? null,
          contentTypeId: definition.id,
          excerpt: excerptOf(indexed.get(key)?.text, title),
          image: bookmarks.imageField
            ? imageOf(row[bookmarks.imageField])
            : null,
          itemId: key,
          label,
          locale: served,
          pluginId: entry.pluginId,
          savedAt: target.savedAt,
          title: cut(title, TITLE_LENGTH),
          url,
        });
      }
    }),
  );

  return cards;
};

/** Bookmarks resolved per round of the export, so a long list stays bounded. */
const EXPORT_BATCH = 200;

/** One bookmark in the member's data export. */
export interface ExportedContentBookmark {
  contentTypeId: string;
  itemId: string;
  savedAt: string;
  title: null | string;
  url: null | string;
}

/**
 * Every bookmark of the signed-in member for their own data export (GDPR
 * Art. 15 and 20): type, id and save time for each, plus the title and link
 * of the ones they can still read. Nothing of a record they can no longer
 * read is exported beyond the ids they saved. Server-only.
 */
export const exportContentBookmarks = async (
  c: Context,
  userId: number,
): Promise<ExportedContentBookmark[]> => {
  const rows = await listAllMemberBookmarks(c.get("db"), userId);
  const exported: ExportedContentBookmark[] = [];
  for (let start = 0; start < rows.length; start += EXPORT_BATCH) {
    const batch = rows.slice(start, start + EXPORT_BATCH);
    const cards = await resolveContentBookmarkCards(c, batch, {});
    for (const row of batch) {
      const card = cards.get(`${row.contentTypeId}:${row.itemId}`);
      exported.push({
        contentTypeId: row.contentTypeId,
        itemId: row.itemId,
        savedAt: row.savedAt.toISOString(),
        title: card?.title ?? null,
        url: card?.url ?? null,
      });
    }
  }

  return exported;
};
