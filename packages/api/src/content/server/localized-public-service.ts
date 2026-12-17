import type { SQL } from "drizzle-orm";
import type {
  PgColumn,
  PgTable,
  PgTableWithColumns,
  TableConfig,
} from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, exists, inArray, not, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import type {
  PaginationCursorColumn,
  PaginationCursorSelection,
} from "../../lib/with-pagination";
import type { ContentAccessActor } from "../access/policy";
import type { ContentIdOf } from "../ids";
import type { AnyContentTypeDefinition, ContentPublicSelect } from "../types";
import type { ContentAdvancedStore } from "./advanced-store";
import type { ContentLanguage } from "./language-resolver";
import type {
  ContentPublicProjection,
  ContentPublicService,
} from "./public-service";

import { withPagination } from "../../lib/with-pagination";
import { contentPublicAccessCondition } from "../access/server/source";
import {
  CONTENT_PUBLIC_DEFAULT_PAGE_SIZE,
  CONTENT_PUBLIC_MAX_PAGE_SIZE,
} from "../const";
import { ContentEngineError } from "../errors";
import { partitionContentFields } from "../localization";
import { isContentReferenceCollection, splitContentFieldPath } from "../paths";
import { publicOrderableColumns } from "../registry";
import {
  contentPublicListCondition,
  flagHiddenContentRows,
} from "./hidden-list";
import { findContentLanguage } from "./language-resolver";
import { createContentPublicRowHydrator } from "./public-row-hydration";
import {
  clampContentPublicPageSize,
  contentPublicCollectionFields,
  contentPublicPeopleColumnFields,
  createContentProjectionReaders,
  createContentPublicProjector,
} from "./public-service";
import {
  contentPublicReadCondition,
  contentTranslationPublicationColumns,
  publicationColumns,
  publishedCondition,
} from "./publication";
import {
  buildFilterCondition,
  buildOrderColumn,
  buildSearchCondition,
} from "./query";

const LANGUAGE_KEY = "_languageId";

const conditions = (...parts: (SQL | undefined)[]): SQL | undefined => {
  const present = parts.filter((part): part is SQL => part !== undefined);
  if (present.length === 0) return undefined;

  return present.length === 1 ? present[0] : and(...present);
};

const anyOf = (...parts: (SQL | undefined)[]): SQL | undefined => {
  const present = parts.filter((part): part is SQL => part !== undefined);
  if (present.length === 0) return undefined;

  return present.length === 1 ? present[0] : or(...present);
};

/** The one or two languages one public read touches. */
interface ResolvedLocale {
  /** The default language, when this read is allowed to fall back to it. */
  fallbackTo: ContentLanguage | null;
  requested: ContentLanguage;
}

const EMPTY_PAGE = {
  count: 0,
  currentPage: null,
  pageSize: CONTENT_PUBLIC_DEFAULT_PAGE_SIZE,
  totalPages: 0,
  endCursor: null,
  hasNextPage: false,
  hasPreviousPage: false,
  startCursor: null,
  totalCount: 0,
};

/**
 * Builds the public read service of a localized content type. Plugins use the model's `publicService` factory instead,
 * which passes the right tables and columns.
 */
export const createContentLocalizedPublicService = <
  TDefinition extends AnyContentTypeDefinition,
>({
  advanced,
  c,
  columns,
  definition,
  table,
  translationColumns,
  translationTable,
}: {
  /** The collection store, or nothing for a content type that declares none. */
  advanced?: ContentAdvancedStore;
  c: Context;
  columns: Record<string, PgColumn>;
  definition: TDefinition;
  table: PgTableWithColumns<TableConfig>;
  translationColumns: Record<string, PgColumn>;
  translationTable: PgTable;
}): ContentPublicService<TDefinition> => {
  const contentTypeId = definition.id;
  const publicApi = definition.publicApi;
  const localization = definition.localization;

  if (!publicApi.enabled || !localization.enabled) {
    throw new ContentEngineError(
      "The localized public service needs both `publicApi: { path, fields }` and `localization: { defaultLocale }`.",
      { contentTypeId },
    );
  }

  const { collectionFields, localizedFields, sharedFields } =
    partitionContentFields(definition.fields);
  const isLocalized = (name: string): boolean =>
    localizedFields[name] !== undefined;

  const basePublication = publicationColumns(definition, columns);
  const translationPublication = contentTranslationPublicationColumns(
    definition,
    translationColumns,
  );

  const primaryCursor = columns.id as PaginationCursorColumn;
  const orderable = publicOrderableColumns(definition);

  const ownerOf = (name: string): string => {
    const path = splitContentFieldPath(name);

    return path ? path[0] : name;
  };
  const isColumnField = (name: string): boolean => {
    const fieldValue = definition.fields[ownerOf(name)];

    if (!fieldValue) return true;
    if (fieldValue.kind === "repeatable") return false;

    return !isContentReferenceCollection(fieldValue);
  };
  const localizedColumnByPath = new Map(
    definition.advanced.leaves
      .filter(leaf => leaf.localized)
      .map(leaf => [leaf.path, leaf.columnName]),
  );

  // Two aliases of the same table, because one statement reads it twice: the
  // language the reader asked for, and the one it may fall back to. Named rather
  // than positional so the generated SQL stays legible in a slow-query log.
  const requestedTable = alias(translationTable, "vn_locale");
  const fallbackTable = alias(translationTable, "vn_fallback");
  const requestedRows = requestedTable as unknown as Record<string, PgColumn>;
  const fallbackRows = fallbackTable as unknown as Record<string, PgColumn>;

  const publishedTranslation = (languageId: number, extra?: SQL): SQL =>
    exists(
      c
        .get("db")
        .select({ one: sql`1` })
        .from(translationTable)
        .where(
          conditions(
            eq(translationColumns.itemId, columns.id),
            eq(translationColumns.languageId, languageId),
            publishedCondition(translationPublication),
            extra,
          ),
        ),
    );

  const visibleIn = (
    { fallbackTo, requested }: ResolvedLocale,
    extra?: SQL,
  ): SQL | undefined => {
    const direct = publishedTranslation(requested.id, extra);
    if (!fallbackTo) return direct;
    // Without a filter we only need to know that either language exists.
    if (!extra) return or(direct, publishedTranslation(fallbackTo.id));

    return anyOf(
      direct,
      conditions(
        not(publishedTranslation(requested.id)),
        publishedTranslation(fallbackTo.id, extra),
      ),
    );
  };

  const joinOn = (
    rows: Record<string, PgColumn>,
    languageId: number,
  ): SQL | undefined =>
    conditions(
      eq(rows.itemId, columns.id),
      eq(rows.languageId, languageId),
      publishedCondition({
        publishedAt: rows.publishedAt,
        status: rows.status,
      }),
    );

  const translationColumnName = (name: string): string =>
    localizedColumnByPath.get(name) ?? name;

  const localizedValue = (
    name: string,
    withFallback: boolean,
  ): PgColumn | SQL => {
    const column = translationColumnName(name);

    return withFallback
      ? sql`case when ${requestedRows.itemId} is not null then ${requestedRows[column]} else ${fallbackRows[column]} end`
      : requestedRows[column];
  };

  /**
   * Everything one projection needs, built once: which exposed columns come off
   * the base row and which off the translation, the hydrator and the projector.
   */
  const reader = (projection: ContentPublicProjection) => {
    const exposedColumns = projection.fields.filter(isColumnField);
    const exposedShared = exposedColumns.filter(
      name => !isLocalized(ownerOf(name)),
    );
    const exposedLocalized = exposedColumns.filter(name =>
      isLocalized(ownerOf(name)),
    );

    return {
      hydrate: createContentPublicRowHydrator({
        advanced,
        c,
        definition,
        people: projection.people,
        publicCollections: contentPublicCollectionFields(
          definition,
          projection.fields,
        ),
      }),
      project: createContentPublicProjector(definition, projection),
      selection: (withFallback: boolean): Record<string, PgColumn | SQL> => ({
        id: columns.id,
        // Shared values off the base row - including `createdAt`, `updatedAt`
        // and `publishedAt`, which on a public response mean "this published
        // thing", not "this translation row". A reader has no notion of a
        // translation to attribute a timestamp to.
        ...Object.fromEntries(exposedShared.map(name => [name, columns[name]])),
        ...Object.fromEntries(
          contentPublicPeopleColumnFields(definition, projection.people).map(
            name => [name, columns[name]],
          ),
        ),
        ...Object.fromEntries(
          exposedLocalized.map(name => [
            name,
            localizedValue(name, withFallback),
          ]),
        ),
        [LANGUAGE_KEY]: withFallback
          ? sql<number>`case when ${requestedRows.itemId} is not null then ${requestedRows.languageId} else ${fallbackRows.languageId} end`
          : requestedRows.languageId,
      }),
    };
  };
  type Reader = ReturnType<typeof reader>;

  const { readerFor, listReader } = createContentProjectionReaders(
    definition,
    reader,
  );

  /**
   * Turns a locale into the one or two languages this read touches.
   *
   * `null` - not a throw - for a locale that names no language or one the install
   * has switched off. A public reader gets the same 404 as for a record that does
   * not exist: which locales an install serves is not something an anonymous
   * request needs to learn, and a `ContentLanguageError` escaping here would put a
   * raw engine message on a public route.
   *
   * The fallback language is resolved from the database too, never assumed from
   * `defaultLocale`: whether that string names a usable row is a fact about the
   * installation, and the boot guard is what reports it properly.
   */
  const resolveLocale = async (
    locale: string | undefined,
  ): Promise<null | ResolvedLocale> => {
    const requested = await findContentLanguage(
      c,
      locale ?? localization.defaultLocale,
    );
    if (!requested?.isEnabled) return null;

    if (localization.fallback !== "default") {
      return { fallbackTo: null, requested };
    }

    const defaultLanguage = await findContentLanguage(
      c,
      localization.defaultLocale,
    );
    if (!defaultLanguage || defaultLanguage.id === requested.id) {
      return { fallbackTo: null, requested };
    }

    return { fallbackTo: defaultLanguage, requested };
  };

  const projectRow = (
    { project }: Reader,
    row: Record<string, unknown>,
    { fallbackTo, requested }: ResolvedLocale,
  ): ContentPublicSelect<TDefinition> => ({
    ...project(row),
    // The language this row is actually in, which is not always the one that
    // was asked for. Without it a reader cannot tell a Polish article from an
    // English one served through the fallback - and `hreflang`, a language
    // switcher and a "not translated yet" notice all need that distinction.
    locale:
      fallbackTo !== null && row[LANGUAGE_KEY] === fallbackTo.id
        ? fallbackTo.locale
        : requested.locale,
  });

  /**
   * Runs one read with the translation join attached.
   *
   * The two branches are kept separate rather than folded into a conditional
   * join, because the shapes are genuinely different: without a fallback the join
   * is `INNER` and a row with no published translation in the requested language
   * is not in the result at all, and with one it is two `LEFT` joins so the `CASE`
   * has something to choose between. The `WHERE` has already excluded the rows
   * where neither matched.
   */
  const read = async (
    { selection }: Reader,
    scope: ResolvedLocale,
    where: SQL | undefined,
    {
      cursorSelection,
      limit,
      offset = 0,
      order,
    }: {
      /** Only a paginated read asks for one; a single read has nothing to mint. */
      cursorSelection?: PaginationCursorSelection;
      limit: number;
      offset?: number;
      order?: SQL;
    },
  ): Promise<Record<string, unknown>[]> => {
    const query = c
      .get("db")
      .select({ ...selection(scope.fallbackTo !== null), ...cursorSelection })
      .from(table);

    if (!scope.fallbackTo) {
      const scoped = query
        .innerJoin(requestedTable, joinOn(requestedRows, scope.requested.id))
        .where(where);

      return order
        ? await scoped.orderBy(order).limit(limit).offset(offset)
        : await scoped.limit(limit).offset(offset);
    }

    const scoped = query
      .leftJoin(requestedTable, joinOn(requestedRows, scope.requested.id))
      .leftJoin(fallbackTable, joinOn(fallbackRows, scope.fallbackTo.id))
      .where(where);

    return order
      ? await scoped.orderBy(order).limit(limit).offset(offset)
      : await scoped.limit(limit).offset(offset);
  };

  const readOne = async (
    projection: Reader,
    resolved: ResolvedLocale,
    condition: SQL | undefined,
    {
      actor,
      hidden = false,
      strict = false,
    }: { actor?: ContentAccessActor; hidden?: boolean; strict?: boolean } = {},
  ): Promise<ContentPublicSelect<TDefinition> | null> => {
    // A strict read must not fall back - `findBySlug`. Dropping the fallback
    // language makes the join inner and the visibility test single-armed, so
    // there is no arm left that could resolve another language.
    const scope: ResolvedLocale = strict
      ? { fallbackTo: null, requested: resolved.requested }
      : resolved;

    const [row] = await read(
      projection,
      scope,
      conditions(
        contentPublicReadCondition(basePublication, { hidden }),
        visibleIn(scope),
        condition,
        await contentPublicAccessCondition(c, definition, { actor }),
      ),
      { limit: 1 },
    );

    if (!row) return null;

    const [withAdvanced] = await projection.hydrate([row]);

    return projectRow(projection, withAdvanced, scope);
  };

  const batchCondition = async (
    ids: readonly ContentIdOf<TDefinition>[],
    resolved: ResolvedLocale,
    actor?: ContentAccessActor,
    hidden = false,
  ) =>
    conditions(
      publishedCondition(
        hidden ? { ...basePublication, hiddenAt: undefined } : basePublication,
      ),
      visibleIn(resolved),
      inArray(columns.id, [...ids]),
      await contentPublicAccessCondition(c, definition, { actor }),
    );

  return {
    findById: async (id, options) => {
      const resolved = await resolveLocale(options?.locale);
      if (!resolved) return null;

      return await readOne(readerFor(options), resolved, eq(columns.id, id), {
        actor: options?.actor,
        hidden: options?.hidden,
      });
    },

    findBySlug: async (slug, options) => {
      const resolved = await resolveLocale(options?.locale);
      if (!resolved) return null;

      const slugField = publicApi.slugField;

      // A localized slug is matched inside the translation, a shared one on the
      // base row.
      const slugIn = (languageId: number): SQL =>
        isLocalized(slugField)
          ? publishedTranslation(
              languageId,
              eq(translationColumns[slugField], slug),
            )
          : eq(columns[slugField], slug);

      const projection = readerFor(options);
      const row = await readOne(
        projection,
        resolved,
        slugIn(resolved.requested.id),
        { actor: options?.actor, hidden: options?.hidden, strict: true },
      );
      if (row || !options?.fallback || !resolved.fallbackTo) return row;

      return await readOne(
        projection,
        resolved,
        slugIn(resolved.fallbackTo.id),
        { actor: options?.actor, hidden: options?.hidden },
      );
    },

    findManyByIds: async (ids, options) => {
      if (ids.length === 0) return [];
      const resolved = await resolveLocale(options?.locale);
      if (!resolved) return [];

      const projection = readerFor(options);
      const rows = await read(
        projection,
        resolved,
        await batchCondition(ids, resolved, options?.actor, options?.hidden),
        { limit: ids.length },
      );

      return (await projection.hydrate(rows)).map(row =>
        projectRow(projection, row, resolved),
      );
    },

    findReadableIds: async (ids, options) => {
      if (ids.length === 0) return [];
      const resolved = await resolveLocale(options?.locale);
      if (!resolved) return [];

      // The visibility predicate already checks published translations. No
      // translation columns or joins are needed just to decide visibility.
      const rows = await c
        .get("db")
        .select({ id: columns.id })
        .from(table)
        .where(await batchCondition(ids, resolved, options?.actor));

      return rows.map(row => row.id as ContentIdOf<TDefinition>);
    },

    findMany: async ({
      actor,
      filters = {},
      hidden,
      locale,
      orderBy,
      query = {},
    } = {}) => {
      const resolved = await resolveLocale(locale);
      if (!resolved) return { edges: [], pageInfo: EMPTY_PAGE };

      const raw = filters as Record<string, unknown>;
      const sharedFilters = Object.fromEntries(
        Object.entries(raw).filter(([name]) => !isLocalized(ownerOf(name))),
      );
      const localizedFilters = Object.fromEntries(
        Object.entries(raw).filter(([name]) => isLocalized(ownerOf(name))),
      );

      const list = listReader();
      const sharedSearchable = publicApi.searchableFields.filter(
        name => !isLocalized(ownerOf(name)),
      );
      const localizedSearchable = publicApi.searchableFields.filter(name =>
        isLocalized(ownerOf(name)),
      );

      const term = query.search;
      const sharedSearch = buildSearchCondition(
        sharedSearchable.map(name => columns[name]),
        term,
      );
      const localizedSearch = buildSearchCondition(
        localizedSearchable.map(name => translationColumns[name]),
        term,
      );

      const where = conditions(
        await contentPublicAccessCondition(c, definition, { actor }),
        contentPublicListCondition({ advanced, columns, definition }, hidden),
        // The localized filter goes through the same visibility test as the read
        // itself, so a filter can only ever match the translation the reader
        // would actually be shown.
        visibleIn(
          resolved,
          buildFilterCondition({
            allowed: publicApi.filterableFields,
            columns: translationColumns,
            contentTypeId,
            fields: localizedFields,
            filters: localizedFilters,
          }),
        ),
        buildFilterCondition({
          allowed: publicApi.filterableFields,
          columns,
          contentTypeId,
          fields: { ...collectionFields, ...sharedFields },
          filters: sharedFilters,
          membership: advanced?.membershipCondition,
        }),
        anyOf(
          sharedSearch,
          localizedSearch === undefined
            ? undefined
            : visibleIn(resolved, localizedSearch),
        ),
      );

      const data = await withPagination({
        c,
        params: {
          query: {
            ...query,
            first: clampContentPublicPageSize(query.first),
            last: clampContentPublicPageSize(query.last),
            // Folded into `where` above so the term is escaped and so it can
            // reach the translation table at all; handing it to `withPagination`
            // would build an unescaped `ilike` over base columns only.
            search: undefined,
          },
        },
        primaryCursor,
        // Ordering is a base-table column by construction:
        // `publicApi.orderableFields` refuses a localized field, because a page
        // ordered by a localized title would reshuffle itself for every language
        // and paginate inconsistently across a fallback set.
        orderBy: {
          column: buildOrderColumn({
            columns,
            contentTypeId,
            fallback: publicApi.defaultOrderBy,
            orderBy: orderBy?.column,
            orderable,
          }),
          order: orderBy?.order ?? publicApi.defaultOrder,
        },
        table,
        where,
        query: async ({
          cursorSelection,
          limit,
          offset,
          orderBy: order,
          where: paged,
        }) =>
          await read(list, resolved, paged, {
            cursorSelection,
            limit:
              typeof limit === "number"
                ? Math.min(limit, CONTENT_PUBLIC_MAX_PAGE_SIZE + 1)
                : CONTENT_PUBLIC_DEFAULT_PAGE_SIZE,
            offset,
            order,
          }),
      });

      const edges = (await list.hydrate(data.edges)).map(row =>
        projectRow(list, row, resolved),
      );

      return {
        edges: hidden
          ? await flagHiddenContentRows(c, { columns, rows: edges, table })
          : edges,
        pageInfo: data.pageInfo,
      };
    },
  };
};
