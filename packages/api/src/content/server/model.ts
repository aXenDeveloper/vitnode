import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import type { ContentIdOf } from "../ids";
import type { ContentSchemas, ContentTranslationSchemas } from "../schemas";
import type {
  AnyContentTypeDefinition,
  ResolvedContentLocalizationConfig,
} from "../types";
import type { ContentAdvancedStore } from "./advanced-store";
import type { ContentAutomationAction } from "./automations";
import type { ContentDeliveryService } from "./delivery-service";
import type { ContentEditorialService } from "./editorial-service";
import type { ContentLocalizedService } from "./localized-service";
import type { ContentPublicService } from "./public-service";
import type { RevisionTrigger } from "./revision-trigger";
import type { ContentService } from "./service";
import type { ContentTranslationEditorialService } from "./translation-editorial-service";
import type { ContentTranslationModel } from "./translation-model";
import type {
  ContentAdvancedTables,
  ContentColumnName,
  ContentProvenanceTables,
  ContentReferences,
  ContentTableFor,
  ContentTranslationColumnName,
  ContentTranslationTableFor,
} from "./types";

import { ContentEngineError } from "../errors";
import { contentTagLimitFor, withContentTagLimit } from "../tags/server/limit";
import { withContentTagsStore } from "../tags/server/store";
import { createContentAdvancedStore } from "./advanced-store";
import { createContentAdvancedTables } from "./advanced-tables";
import { createContentDeliveryService } from "./delivery-service";
import { createContentEditorialService } from "./editorial-service";
import { createContentLocalizedPublicService } from "./localized-public-service";
import { createContentLocalizedService } from "./localized-service";
import { createContentProvenanceTables } from "./provenance-tables";
import { createContentPublicService } from "./public-service";
import { createContentService } from "./service";
import { contentTableColumns, createContentTable } from "./table";
import { createContentTranslationEditorialService } from "./translation-editorial-service";
import { createContentTranslationModel } from "./translation-model";
import {
  contentTranslationTableColumns,
  createContentTranslationTable,
} from "./translation-table";

export interface ContentModerationScope<TColumn extends string = string> {
  column: TColumn;
  family: string;
}

/**
 * The server-side half of a content type: its Drizzle tables and the services
 * that read and write them. Built by {@link createContentModel}; server-only.
 *
 * Every service is a factory taking the request's Hono context, so it runs on
 * that request's database handle. Services for options the definition did not
 * enable are `undefined`.
 */
export interface ContentModel<TDefinition extends AnyContentTypeDefinition> {
  /** Reads and writes of to-many relations and repeatable rows. */
  advanced: ContentAdvancedStore;

  /** Generated junction and repeatable child tables. Export them for Drizzle Kit. */
  advancedTables: ContentAdvancedTables;
  /** Column name -> Drizzle column, for filters, ordering and custom queries. */
  columns: Record<ContentColumnName<TDefinition>, PgColumn>;
  definition: TDefinition;

  /** Canonical URLs, redirects, alternates and sitemap entries. Needs `delivery`. */
  deliveryService:
    | ((c: Context, options: { pluginId: string }) => ContentDeliveryService)
    | undefined;

  /**
   * Versioned writes with revisions, publish/unpublish and schedules.
   * Needs `editorial`.
   */
  editorialService:
    | ((
        c: Context,
        options: { pluginId: string },
      ) => ContentEditorialService<TDefinition>)
    | undefined;

  localization: ResolvedContentLocalizationConfig;

  /** Reads and writes a record together with one language's translation. Needs `localization`. */
  localizedService:
    | ((
        c: Context,
        options?: { pluginId?: string },
      ) => ContentLocalizedService<TDefinition>)
    | undefined;

  moderationScope: ContentModerationScope | null;
  automationActions?: Record<string, ContentAutomationAction>;

  /**
   * Generated tables of `historicalAttribution` and `attachmentBindings`, each
   * `null` until a field opts in. Export them for Drizzle Kit.
   */
  provenanceTables: ContentProvenanceTables;
  /** Public, allowlisted reads of published records. Needs `publicApi`. */
  publicService:
    | ((c: Context) => ContentPublicService<TDefinition>)
    | undefined;
  /** The definition's schemas, re-typed for this concrete content type. */
  schemas: ContentSchemas<TDefinition>;
  /** Typed repository bound to the request's database handle. */
  service: (c: Context) => ContentService<TDefinition>;
  /** The generated `pgTable`. Export it so Drizzle Kit can find it. */
  table: ContentTableFor<TDefinition>;
  /**
   * Column name -> Drizzle column on the translation table, or `null` when the
   * content type is not localized.
   */
  translationColumns: null | Record<
    ContentTranslationColumnName<TDefinition>,
    PgColumn
  >;

  /** Editorial operations on one translation. Needs `editorial` and `localization`. */
  translationEditorialService:
    | ((
        c: Context,
        options: { pluginId: string },
      ) => ContentTranslationEditorialService<TDefinition>)
    | undefined;
  /** The per-language schemas, or `null`. Mirrored off `schemas.translation`. */
  translationSchemas: ContentTranslationSchemas<TDefinition> | null;

  /** Raw access to translation rows. Needs `localization`. */
  translationService:
    | ((c: Context) => ContentTranslationModel<TDefinition>)
    | undefined;

  /** The generated `<tableName>_translations` table, or `null`. Export it for Drizzle Kit. */
  translationTable: ContentTranslationTableFor<TDefinition> | null;
}

export type AnyContentModel =
  ContentModel<// Deliberately `any`, like Drizzle's `AnyPgTable`: `ContentModel` is
  // invariant in its definition, and Drizzle v1's conditional `infer` makes
  // TypeScript compare it structurally. Narrowing even one member would force
  // that comparison for every concrete `ContentModel<T>`. Read the definition
  // back through `contentDefinitionOf` instead.
  // oxlint-disable-next-line typescript/no-explicit-any
  any>;

export const contentDefinitionOf = (
  model: AnyContentModel,
): AnyContentTypeDefinition => model.definition as AnyContentTypeDefinition;

export interface RegisteredContentModel {
  model: AnyContentModel;
  pluginId: string;
}

/** Finds the model for one content type id, or `undefined`. */
export const findContentModel = (
  models: readonly RegisteredContentModel[],
  contentTypeId: string,
): RegisteredContentModel | undefined =>
  models.find(entry => entry.model.definition.id === contentTypeId);

/**
 * Builds the {@link ContentModel} of a content type: generates its Drizzle
 * tables and wires its services. Call it once per content type in the plugin's
 * `src/database/*.ts` and export every table it generates, so Drizzle Kit can
 * discover them. Server-only.
 *
 * @param definition The result of `defineContentType()`.
 * @param options.references Target columns of `field.relation()` fields, as
 * thunks, so the foreign key can point at a table defined in another file.
 * Self-relations need none.
 * @param options.moderationScope `{ column, family }`: the column whose value
 * scopes moderator permissions, e.g. the category or container a record
 * belongs to.
 *
 * @example
 * ```ts
 * import { createContentModel } from "@vitnode/api/content/server";
 *
 * import { blogPostContentType } from "@/content/post";
 *
 * import { blog_categories } from "./categories";
 *
 * export const postContent = createContentModel(blogPostContentType, {
 *   references: { categoryId: () => blog_categories.id },
 * });
 *
 * export const blog_posts = postContent.table;
 * export const blog_posts_translations = postContent.translationTable;
 * ```
 */
export const createContentModel = <
  TDefinition extends AnyContentTypeDefinition,
>(
  definition: TDefinition,
  options: {
    /** Registered server-side actions, available only with editorial.automations. */
    automationActions?: Record<string, ContentAutomationAction>;
    /** Queue work transactionally on shared revisions of an editorial type. */
    revisionTriggers?: readonly RevisionTrigger[];
    moderationScope?: ContentModerationScope<ContentColumnName<TDefinition>>;
    references?: ContentReferences<TDefinition["fields"]>;
  } = {},
): ContentModel<TDefinition> => {
  if (options.revisionTriggers?.length && !definition.editorial.enabled) {
    throw new Error("Revision triggers require editorial content.");
  }
  for (const action of Object.keys(options.automationActions ?? {})) {
    if (
      !definition.editorial.automations ||
      action === "expire" ||
      !/^[a-z][a-z0-9_]{0,62}$/.test(action)
    ) {
      throw new Error(
        `Check the automation action "${action}" on ${definition.id}.`,
      );
    }
  }
  const table = createContentTable(definition, options);
  const columns = contentTableColumns(definition, table);
  const advancedTables = createContentAdvancedTables(definition, {
    ...options,
    table,
  });
  // One store per model: it holds only the resolved tables and memoised
  // foreign-key targets, and every method takes the handle it runs on.
  const collections = createContentAdvancedStore({
    definition,
    table,
    tables: advancedTables,
  });
  const advanced: ContentAdvancedStore = withContentTagsStore(
    collections,
    definition,
  );
  // Reading `schemas` through the `AnyContentTypeDefinition` constraint widens
  // the row types; the object was built from this very definition, so this
  // restores what TypeScript lost.
  const schemas: ContentSchemas<TDefinition> = definition.schemas;

  // What the writing services take, per tag limit. The limit belongs to the app
  // that serves the request, while a model is shared by every app in the
  // process. Kept, because the service caches its shape on the store.
  const writesByTagLimit = new Map<
    null | number,
    { advanced: ContentAdvancedStore; schemas: ContentSchemas<TDefinition> }
  >();
  const writesFor = (c: Context) => {
    const max = contentTagLimitFor(c, definition);
    const known = writesByTagLimit.get(max);
    if (known) return known;

    const writes =
      max === null
        ? { advanced, schemas }
        : {
            advanced:
              max === definition.tags.max
                ? advanced
                : withContentTagsStore(collections, definition, max),
            schemas: withContentTagLimit(schemas, max),
          };
    writesByTagLimit.set(max, writes);

    return writes;
  };

  const localized = definition.localization.enabled;
  const translationTable = localized
    ? createContentTranslationTable(definition, { table })
    : null;
  const translationColumns = translationTable
    ? contentTranslationTableColumns(definition, translationTable)
    : null;
  const translationSchemas = schemas.translation;
  const provenanceTables = createContentProvenanceTables(definition, {
    table,
    translationTable,
  });
  const translationSearch =
    translationTable && translationColumns
      ? { columns: translationColumns, table: translationTable }
      : undefined;

  const duplicateTranslations = (c: Context) =>
    translationSearch && translationSchemas
      ? { ...translationSearch, model: () => buildTranslations(c) }
      : undefined;

  const buildTranslations = (
    c: Context,
  ): ContentTranslationModel<TDefinition> => {
    if (!translationTable || !translationColumns || !translationSchemas) {
      throw new ContentEngineError(
        "This content type has no `localization` block, so it has no translations.",
        { contentTypeId: definition.id },
      );
    }

    return createContentTranslationModel({
      c,
      columns: translationColumns,
      definition,
      provenance: provenanceTables,
      schemas: translationSchemas,
      table,
      translationTable,
    });
  };

  const buildService = (c: Context) =>
    createContentService({
      ...writesFor(c),
      c,
      columns,
      definition,
      provenance: provenanceTables,
      table,
      translation: duplicateTranslations(c),
    });

  // Needs both: localization for the table it writes and `editorial` for the
  // history.
  const buildTranslationEditorial =
    localized && definition.editorial.enabled && translationSchemas
      ? (
          c: Context,
          {
            pluginId,
            translations = buildTranslations(c),
          }: {
            pluginId: string;
            translations?: ContentTranslationModel<TDefinition>;
          },
        ) =>
          createContentTranslationEditorialService({
            c,
            definition,
            pluginId,
            schemas: translationSchemas,
            translations,
          })
      : undefined;

  const model: ContentModel<TDefinition> = {
    advanced,
    advancedTables,
    columns,
    definition,
    // Reads `model` lazily: the delivery service needs `publicService`, the
    // table and the translation table, all assigned by the time a request calls
    // this.
    deliveryService:
      definition.delivery.enabled && definition.publicApi.enabled
        ? (c: Context, { pluginId }: { pluginId: string }) =>
            createContentDeliveryService({ c, model, pluginId })
        : undefined,
    // A revision is stamped with its owner, and `createContentModel`, called
    // from `src/database/*.ts`, does not know the plugin id - so callers pass
    // it.
    editorialService: definition.editorial.enabled
      ? (c: Context, { pluginId }: { pluginId: string }) =>
          createContentEditorialService({
            ...writesFor(c),
            revisionTriggers: options.revisionTriggers,
            c,
            // Publishes the record's languages in its own transaction, through
            // the editorial layer that gives each a revision and an address.
            // `null` for a content type with no languages to move.
            cascadeTranslations: buildTranslationEditorial
              ? async ({ actor, itemId, operation, tx }) => {
                  const translations = buildTranslations(c);
                  const editorial = buildTranslationEditorial(c, {
                    pluginId,
                    translations,
                  });

                  // Read in the caller's transaction, so a language created a
                  // moment ago in the same transaction is moved too.
                  const recordId = itemId as ContentIdOf<TDefinition>;
                  const rows = await translations.findManyForItem(recordId, {
                    tx,
                  });

                  let moved = 0;

                  for (const row of rows) {
                    // A switched-off locale stays where it is on the way up:
                    // publishing into it is refused, and that must not make
                    // the whole record unpublishable. On the way down it
                    // moves like any other.
                    // One transaction: its connection runs one statement at a time.
                    // react-doctor-disable-next-line react-doctor/async-await-in-loop
                    const language = await translations.resolveLanguage(
                      row.locale,
                      { requireEnabled: false, tx },
                    );
                    if (operation === "publish" && !language.isEnabled) {
                      continue;
                    }

                    const outcome = await editorial[operation](
                      recordId,
                      row.locale,
                      { actor, tx },
                    );
                    if (outcome?.changed === true) moved += 1;
                  }

                  return moved;
                }
              : null,
            columns,
            definition,
            pluginId,
            provenance: provenanceTables,
            table,
            translations:
              translationSearch && buildTranslationEditorial
                ? {
                    ...translationSearch,
                    editorial: () => buildTranslationEditorial(c, { pluginId }),
                    model: () => buildTranslations(c),
                  }
                : undefined,
          })
      : undefined,
    localization: definition.localization,
    ...(options.automationActions
      ? { automationActions: options.automationActions }
      : {}),
    moderationScope: options.moderationScope ?? null,
    provenanceTables,
    localizedService: localized
      ? (c: Context, options?: { pluginId?: string }) => {
          const translations = buildTranslations(c);
          const owner = options?.pluginId;

          return createContentLocalizedService({
            c,
            definition,
            // Shares the request's translation model, so both halves of an
            // atomic create resolve the language through one cache.
            // Only when the caller named the owning plugin: a revision is
            // stamped with it, and the cleanup job keys off that column.
            editorial:
              owner === undefined
                ? undefined
                : buildTranslationEditorial?.(c, {
                    pluginId: owner,
                    translations,
                  }),
            service: buildService(c),
            translations,
          });
        }
      : undefined,
    // Chosen by the definition: a route builder is written against
    // `AnyContentTypeDefinition` and cannot know which it was handed.
    publicService: definition.publicApi.enabled
      ? (c: Context) =>
          localized && translationTable && translationColumns
            ? createContentLocalizedPublicService({
                advanced,
                c,
                columns,
                definition,
                table,
                translationColumns,
                translationTable,
              })
            : createContentPublicService({
                advanced,
                c,
                columns,
                definition,
                table,
              })
      : undefined,
    schemas,
    service: buildService,
    table,
    translationColumns,
    translationSchemas,
    translationEditorialService: buildTranslationEditorial,
    translationService: localized ? buildTranslations : undefined,
    translationTable,
  };

  return model;
};
