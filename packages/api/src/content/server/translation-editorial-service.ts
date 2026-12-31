import type { Context } from "hono";

import type { ContentIdOf } from "../ids";
import type {
  ContentActor,
  ContentRevisionMeta,
  ContentTranslationRevisionOperation,
  ContentTranslationRevisionSnapshot,
} from "../revisions";
import type { ContentTranslationSchemas } from "../schemas";
import type {
  AnyContentTypeDefinition,
  ContentLocalizedFieldName,
  ContentLocalizedUpdateValues,
  ContentLocalizedValues,
  ContentTranslationRow,
} from "../types";
import type { ContentDeliveryOutcome } from "./delivery-writes";
import type { ContentHeldFilesOptions } from "./files";
import type { ContentLanguage } from "./language-resolver";
import type {
  ContentRevisionPage,
  ContentRevisionsModel,
} from "./revisions-model";
import type { ContentDatabase } from "./service";
import type { ContentTranslationModel } from "./translation-model";

import { isContentTranslationPubliclyVisible } from "../cache";
import {
  ContentEngineError,
  ContentRevisionNotRestorable,
  ContentTranslationVersionConflict,
} from "../errors";
import { partitionContentFields } from "../localization";
import {
  contentFieldPath,
  contentInnerFields,
  splitContentFieldPath,
} from "../paths";
import {
  CONTENT_TRANSLATION_REVISION_AUDIT_ACTIONS,
  contentAuditLabel,
  recordContentAudit,
} from "./audit";
import {
  applyContentDeliveryWrite,
  contentSlugHistoryFor,
} from "./delivery-writes";
import { CONTENT_HELD_FILES } from "./files";
import { contentLocaleRouting } from "./locale-routing";
import { diffChangedPaths } from "./query";
import {
  contentTranslationRevisionSnapshot,
  projectTranslationRevisionSnapshot,
} from "./revision-snapshot";
import { createContentRevisionsModel } from "./revisions-model";
import { createSlugNormalizer } from "./slugs";
import { CONTENT_TRANSLATION_INITIAL_VERSION } from "./translation-model";

export interface ContentTranslationEditorialOutcome<TDefinition> {
  /** `false` when nothing moved: no write, no revision, no event, no tags. */
  changed: boolean;
  changedFields: ContentLocalizedFieldName<TDefinition>[];

  delivery?: ContentDeliveryOutcome;
  languageId: number;
  /** The canonical `core_languages.code`, never the caller's casing. */
  locale: string;
  operation: ContentTranslationRevisionOperation;
  /** The localized slug this translation answered to *before* the mutation. */
  previousSlug: null | string;
  restoredFromRevisionId: null | number;
  /** `null` on a no-op, since no revision was written. */
  revisionId: null | number;
  row: ContentTranslationRow<TDefinition>;
  version: number;
}

export interface ContentTranslationEditorialOptions extends ContentHeldFilesOptions {
  actor: ContentActor;
  /** Join an existing transaction instead of opening one. */
  tx?: ContentDatabase;
}

export interface ContentTranslationEditorialWriteOptions extends ContentTranslationEditorialOptions {
  expectedVersion: number;
}

/**
 * Publish and unpublish guard on the state, so the version is optional - the same
 * rule, and the same reasoning, as the base row's transitions.
 */
export interface ContentTranslationEditorialTransitionOptions extends ContentTranslationEditorialOptions {
  expectedVersion?: number;
}

export interface ContentTranslationEditorialService<TDefinition> {
  /** Adds a translation and records its `create` revision. Starts as a draft. */
  create: (
    itemId: ContentIdOf<TDefinition>,
    locale: string,
    values: ContentLocalizedValues<TDefinition>,
    options: ContentTranslationEditorialOptions,
  ) => Promise<ContentTranslationEditorialOutcome<TDefinition>>;

  delete: (
    itemId: ContentIdOf<TDefinition>,
    locale: string,
    options: ContentTranslationEditorialWriteOptions,
  ) => Promise<ContentTranslationEditorialOutcome<TDefinition> | null>;
  /** One revision of one locale, with its snapshot. Scoped by both. */
  findRevision: (
    itemId: ContentIdOf<TDefinition>,
    locale: string,
    revisionId: number,
  ) => Promise<ContentRevisionDetailForLocale | null>;
  /** One locale's history, newest first. Metadata only. */
  listRevisions: (
    itemId: ContentIdOf<TDefinition>,
    locale: string,
    args?: { cursor?: number; limit?: number },
  ) => Promise<ContentRevisionPage>;
  publish: (
    itemId: ContentIdOf<TDefinition>,
    locale: string,
    options: ContentTranslationEditorialTransitionOptions,
  ) => Promise<ContentTranslationEditorialOutcome<TDefinition> | null>;

  restore: (
    itemId: ContentIdOf<TDefinition>,
    locale: string,
    revisionId: number,
    options: ContentTranslationEditorialWriteOptions,
  ) => Promise<ContentTranslationEditorialOutcome<TDefinition> | null>;
  unpublish: (
    itemId: ContentIdOf<TDefinition>,
    locale: string,
    options: ContentTranslationEditorialTransitionOptions,
  ) => Promise<ContentTranslationEditorialOutcome<TDefinition> | null>;
  update: (
    itemId: ContentIdOf<TDefinition>,
    locale: string,
    values: ContentLocalizedUpdateValues<TDefinition>,
    options: ContentTranslationEditorialWriteOptions,
  ) => Promise<ContentTranslationEditorialOutcome<TDefinition> | null>;
}

/** One translation revision with its snapshot, plus the locale it belongs to. */
export interface ContentRevisionDetailForLocale extends ContentRevisionMeta {
  locale: string;
  snapshot: ContentTranslationRevisionSnapshot;
}

/**
 * Builds the editorial service for one translation. Plugins use the model's `translationEditorialService` factory instead,
 * which passes the right tables and columns.
 */
export const createContentTranslationEditorialService = <
  TDefinition extends AnyContentTypeDefinition,
>({
  c,
  definition,
  pluginId,
  schemas,
  translations,
}: {
  c: Context;
  definition: TDefinition;
  pluginId: string;
  schemas: ContentTranslationSchemas<TDefinition>;
  /** The repository this orchestrates. One instance per request, shared. */
  translations: ContentTranslationModel<TDefinition>;
}): ContentTranslationEditorialService<TDefinition> => {
  const contentTypeId = definition.id;

  if (!definition.localization.enabled) {
    throw new ContentEngineError(
      "The translation editorial service needs `localization: { defaultLocale }` on the content type.",
      { contentTypeId },
    );
  }

  if (!definition.editorial.enabled) {
    throw new ContentEngineError(
      "The translation editorial service needs `editorial: true` on the content type - without it there is no revision history for a translation to write to.",
      { contentTypeId },
    );
  }

  const { localizedFields } = partitionContentFields(definition.fields);

  const localizedPaths = Object.entries(localizedFields).flatMap(
    ([name, fieldValue]) =>
      fieldValue.kind === "group"
        ? Object.keys(contentInnerFields(fieldValue)).map(leaf =>
            contentFieldPath(name, leaf),
          )
        : [name],
  ) as ContentLocalizedFieldName<TDefinition>[];

  // The localized slug, if there is one: a URL is built from the first.
  const slugField =
    Object.keys(localizedFields).find(
      name => localizedFields[name].kind === "slug",
    ) ?? null;

  const { withUpdateSlugs } = createSlugNormalizer(
    contentTypeId,
    localizedFields,
  );

  // Only a localized slug is this service's business; the base editorial
  // service owns a shared slug's history.
  const deliveryEnabled =
    definition.delivery.enabled &&
    definition.delivery.slugScope === "localized";
  const slugHistory = contentSlugHistoryFor({ c, definition, pluginId });

  const applyDelivery = async (
    tx: ContentDatabase,
    {
      after,
      before,
      itemId,
      languageId,
      locale,
    }: {
      after: ContentTranslationRow<TDefinition> | null;
      before: ContentTranslationRow<TDefinition> | null;
      itemId: ContentIdOf<TDefinition>;
      languageId: number;
      locale: string;
    },
  ): Promise<ContentDeliveryOutcome | undefined> => {
    if (!deliveryEnabled) return undefined;

    const base = (await translations.findBasePublication(itemId, { tx })) ?? {
      publishedAt: null,
      status: undefined,
    };
    const visible = (
      row: ContentTranslationRow<TDefinition> | null,
    ): boolean => {
      if (row === null) return false;

      return isContentTranslationPubliclyVisible({
        base,
        translation: {
          publishedAt: (row as { publishedAt?: Date | null }).publishedAt,
          status: (row as { status?: string }).status,
        },
      });
    };

    return await applyContentDeliveryWrite({
      definition,
      routing: contentLocaleRouting(c),
      slugHistory,
      transition: {
        isPublic: visible(after),
        itemId,
        languageId,
        locale,
        previousSlug: slugOf(before),
        slug: slugOf(after),
        wasPublic: visible(before),
      },
      tx,
    });
  };

  const invertTranslation = (
    operation: "publish" | "unpublish",
    row: ContentTranslationRow<TDefinition>,
  ): ContentTranslationRow<TDefinition> => ({
    ...row,
    status: operation === "publish" ? "draft" : "published",
  });

  const revisionsFor = (
    languageId: number,
  ): ContentRevisionsModel<ContentTranslationRevisionSnapshot> =>
    createContentRevisionsModel<ContentTranslationRevisionSnapshot>({
      c,
      definition,
      languageId,
      pluginId,
    });

  const language = async (
    locale: string,
    { requireEnabled, tx }: { requireEnabled: boolean; tx?: ContentDatabase },
  ): Promise<ContentLanguage> =>
    await translations.resolveLanguage(locale, { requireEnabled, tx });

  const transact = async <TResult>(
    options: ContentTranslationEditorialOptions,
    body: (tx: ContentDatabase) => Promise<TResult>,
  ): Promise<TResult> => {
    if (options.tx) return await body(options.tx);

    return await c.get("db").transaction(async tx => await body(tx));
  };

  const slugOf = (
    row: ContentTranslationRow<TDefinition> | null,
  ): null | string => {
    if (!row || slugField === null) return null;
    const value = (row.values as Record<string, unknown>)[slugField];

    return typeof value === "string" ? value : null;
  };

  /** The raw column values a snapshot is taken from, flattened out of the row. */
  const snapshotSource = (
    row: ContentTranslationRow<TDefinition>,
  ): Record<string, unknown> => ({
    ...(row.values as Record<string, unknown>),
    createdAt: row.createdAt,
    itemId: row.itemId,
    languageId: row.languageId,
    publishedAt: (row as { publishedAt?: Date | null }).publishedAt ?? null,
    status: (row as { status?: string }).status,
    updatedAt: row.updatedAt,
    version: row.version,
  });

  const capture = async (
    tx: ContentDatabase,
    {
      actor,
      changedFields,
      languageId,
      locale,
      operation,
      restoredFromRevisionId,
      row,
      version,
    }: {
      actor: ContentActor;
      changedFields: readonly string[];
      languageId: number;
      locale: string;
      operation: ContentTranslationRevisionOperation;
      restoredFromRevisionId?: number;
      row: ContentTranslationRow<TDefinition>;
      version: number;
    },
  ): Promise<number> => {
    const revisionId = await revisionsFor(languageId).capture(tx, {
      actor,
      changedFields,
      itemId: row.itemId,
      operation,
      restoredFromRevisionId,
      snapshot: contentTranslationRevisionSnapshot(
        definition,
        { ...snapshotSource(row), version },
        { languageId, locale },
      ),
      version,
    });

    // In the transaction - see the shared service's `capture`.
    await recordContentAudit(c, tx, {
      action: CONTENT_TRANSLATION_REVISION_AUDIT_ACTIONS[operation],
      actor,
      changedFields,
      definition,
      itemId: row.itemId,
      label: contentAuditLabel(definition, row),
      locale,
      metadata: {
        version,
        ...(restoredFromRevisionId === undefined
          ? {}
          : { restoredFromRevisionId }),
      },
      pluginId,
      revisionId,
    });

    return revisionId;
  };

  const unchanged = (
    operation: ContentTranslationRevisionOperation,
    row: ContentTranslationRow<TDefinition>,
  ): ContentTranslationEditorialOutcome<TDefinition> => ({
    changed: false,
    changedFields: [],
    languageId: row.languageId,
    locale: row.locale,
    operation,
    previousSlug: slugOf(row),
    restoredFromRevisionId: null,
    revisionId: null,
    row,
    version: row.version,
  });

  /**
   * What every translation write that moved something ends with, in its
   * transaction: the revision, then the delivery change, then the outcome.
   */
  const committed = async (
    tx: ContentDatabase,
    {
      actor,
      before,
      changedFields = [],
      operation,
      restoredFromRevisionId,
      row,
      version,
    }: {
      actor: ContentActor;
      before: ContentTranslationRow<TDefinition> | null;
      changedFields?: ContentLocalizedFieldName<TDefinition>[];
      operation: ContentTranslationRevisionOperation;
      restoredFromRevisionId?: number;
      row: ContentTranslationRow<TDefinition>;
      version: number;
    },
  ): Promise<ContentTranslationEditorialOutcome<TDefinition>> => {
    const { itemId, languageId, locale } = row;
    const revisionId = await capture(tx, {
      actor,
      changedFields,
      languageId,
      locale,
      operation,
      restoredFromRevisionId,
      row,
      version,
    });
    // One transaction: its connection runs one statement at a time.
    // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
    const delivery = await applyDelivery(tx, {
      after: operation === "delete" ? null : row,
      before,
      itemId,
      languageId,
      locale,
    });

    return {
      changed: true,
      changedFields,
      ...(delivery === undefined ? {} : { delivery }),
      languageId,
      locale,
      operation,
      previousSlug: slugOf(before),
      restoredFromRevisionId: restoredFromRevisionId ?? null,
      revisionId,
      row,
      version,
    };
  };

  /** Publish and unpublish, which differ only in which model method they call. */
  const transition = async (
    itemId: ContentIdOf<TDefinition>,
    locale: string,
    options: ContentTranslationEditorialTransitionOptions,
    operation: "publish" | "unpublish",
  ): Promise<ContentTranslationEditorialOutcome<TDefinition> | null> =>
    await transact(options, async tx => {
      const result = await translations[operation](itemId, locale, {
        expectedVersion: options.expectedVersion,
        tx,
      });
      if (!result) return null;
      if (!result.changed) return unchanged(operation, result.row);

      // Publishing makes the address live, so it is reserved here. Unpublishing
      // writes nothing: the resolver reads the live publication state, not the
      // history.
      return await committed(tx, {
        actor: options.actor,
        before: invertTranslation(operation, result.row),
        operation,
        row: result.row,
        version: result.version,
      });
    });

  return {
    create: async (itemId, locale, values, options) =>
      await transact(options, async tx => {
        // Before the write: the version to start at comes from this locale's
        // history, which is keyed by language id.
        const target = await language(locale, { requireEnabled: true, tx });

        // A translation row is deleted physically, its history is not: starting
        // again at 1 would collide with the first life's `create` revision, so
        // the new row continues the count. Read inside the transaction, so no
        // other writer can take the number.
        const previous = await revisionsFor(target.id).latest(itemId, tx);

        const row = await translations.create(itemId, target.locale, values, {
          [CONTENT_HELD_FILES]: options[CONTENT_HELD_FILES],
          [CONTENT_TRANSLATION_INITIAL_VERSION]: (previous?.version ?? 0) + 1,
          tx,
        });

        // A draft reserves nothing, but a taken address is better reported now
        // than at publish time.
        const created = await committed(tx, {
          actor: options.actor,
          before: null,
          // Everything is new, so every localized field "changed".
          changedFields: localizedPaths,
          operation: "create",
          row,
          version: row.version,
        });

        // ...unless the record is already published. Publishing a record moves
        // every language it has, so one added afterwards as a draft could never
        // be published. It takes the ordinary transition, in this transaction,
        // so it reserves its address and records the publish.
        // One transaction: its connection runs one statement at a time.
        // react-doctor-disable-next-line react-doctor/server-sequential-independent-await
        const base = await translations.findBasePublication(itemId, { tx });
        const published =
          base?.status === "published"
            ? await transition(
                itemId,
                row.locale,
                { actor: options.actor, tx },
                "publish",
              )
            : null;
        if (published?.changed !== true) return created;

        return {
          ...created,
          ...(published.delivery === undefined
            ? {}
            : { delivery: published.delivery }),
          row: published.row,
          version: published.version,
        };
      }),

    delete: async (itemId, locale, options) =>
      await transact(options, async tx => {
        const row = await translations.delete(itemId, locale, {
          expectedVersion: options.expectedVersion,
          tx,
        });
        if (!row) return null;

        // The row is gone, so `version + 1` keeps the per-locale history
        // strictly increasing instead of colliding with the revision that last
        // wrote this version. The slug history is kept: the resolver answers 404
        // for the URL by finding no live translation.
        return await committed(tx, {
          actor: options.actor,
          before: row,
          operation: "delete",
          row,
          version: row.version + 1,
        });
      }),

    findRevision: async (itemId, locale, revisionId) => {
      // Without `requireEnabled`: the history of a switched-off locale stays
      // readable.
      const target = await language(locale, { requireEnabled: false });
      const revision = await revisionsFor(target.id).findById(
        itemId,
        revisionId,
      );
      if (!revision) return null;

      return { ...revision, locale: target.locale };
    },

    listRevisions: async (itemId, locale, args) => {
      const target = await language(locale, { requireEnabled: false });

      return await revisionsFor(target.id).list(itemId, args);
    },

    publish: async (itemId, locale, options) =>
      await transition(itemId, locale, options, "publish"),

    restore: async (itemId, locale, revisionId, options) =>
      await transact(options, async tx => {
        const target = await language(locale, { requireEnabled: true, tx });

        // Scoped by content type, item *and* language before anything is read, so
        // a revision id belonging to another locale is simply not found - it is
        // never fetched and then rejected, which would leak that it exists.
        const revision = await revisionsFor(target.id).findById(
          itemId,
          revisionId,
          tx,
        );
        if (!revision) return null;

        const current = await translations.findByLanguageId(itemId, target.id, {
          tx,
        });
        if (!current) return null;

        const projected = projectTranslationRevisionSnapshot(
          definition,
          revision.snapshot,
        );

        // Validated against the current localized schemas. A field that has
        // since become required fails here, before anything is written, so a
        // restore is all or nothing.
        const parsed = schemas.update.safeParse(projected);
        if (!parsed.success) {
          throw new ContentRevisionNotRestorable({
            contentTypeId,
            fields: [
              ...new Set(
                parsed.error.issues
                  .map(issue => String(issue.path[0] ?? ""))
                  .filter(name => name !== ""),
              ),
            ],
            revisionId,
          });
        }

        const patch = withUpdateSlugs(parsed.data, { id: itemId });
        const currentValues = current.values as Record<string, unknown>;
        // Canonical paths, and group-aware: `current.values` is the *logical*
        // shape, so a scalar diff would compare two `seo` objects by identity and
        // report every restore as a change even when nothing moved.
        const changedFields = diffChangedPaths(
          localizedFields,
          currentValues,
          patch,
        ) as ContentLocalizedFieldName<TDefinition>[];

        if (changedFields.length === 0) return unchanged("restore", current);

        // Through the model rather than a second `UPDATE` here: the slug
        // uniqueness, the version guard and the locale scope are all its rules,
        // and a restore that wrote around them could produce a duplicate URL.
        const result = await translations.update(
          itemId,
          target.locale,
          // Keyed by the owner of each changed path, so a group is written
          // whole: one leaf of it would restore half a state.
          Object.fromEntries(
            [
              ...new Set(
                changedFields.map(
                  path => splitContentFieldPath(path)?.[0] ?? path,
                ),
              ),
            ].map(key => [key, patch[key]]),
          ) as ContentLocalizedUpdateValues<TDefinition>,
          {
            expectedVersion: options.expectedVersion,
            [CONTENT_HELD_FILES]: async () => await Promise.resolve(patch),
            tx,
          },
        );
        if (!result) return null;

        // Unreachable in practice, as the diff proved something moved, but a
        // no-op must not write a revision claiming a restore.
        if (!result.changed) return unchanged("restore", result.row);

        // Restoring an older localized slug moves the canonical URL like an
        // edit does; a restore that changed no slug writes nothing.
        return await committed(tx, {
          actor: options.actor,
          before: current,
          changedFields: result.changedFields,
          operation: "restore",
          restoredFromRevisionId: revisionId,
          row: result.row,
          version: result.version,
        });
      }),

    unpublish: async (itemId, locale, options) =>
      await transition(itemId, locale, options, "unpublish"),

    update: async (itemId, locale, values, options) =>
      await transact(options, async tx => {
        // Read first: the old slug cannot be recovered after the write.
        const before = await translations.findByLocale(itemId, locale, { tx });

        const result = await translations.update(itemId, locale, values, {
          expectedVersion: options.expectedVersion,
          tx,
        });
        if (!result) return null;

        if (!result.changed) return unchanged("update", result.row);

        // After the guarded write, so the reservation is only taken by the writer
        // that actually won this locale's version race.
        return await committed(tx, {
          actor: options.actor,
          before,
          changedFields: result.changedFields,
          operation: "update",
          row: result.row,
          version: result.version,
        });
      }),
  };
};

/** Re-exported so a caller need not reach past this module for the conflict. */
export { ContentTranslationVersionConflict };
