import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";
import type { z } from "zod";

import { and, count, eq, inArray, sql } from "drizzle-orm";
import { isDeepStrictEqual } from "node:util";

import type { ContentAccessScopeRules } from "../../access/policy";
import type { ContentId } from "../../ids";
import type { ContentActor } from "../../revisions";
import type { ContentHistoricalMaintenance } from "../../server/historical-effects";
import type { AnyContentModel } from "../../server/model";
import type { ContentDatabase } from "../../server/service";
import type { AnyContentTypeDefinition } from "../../types";
import type {
  ContentContainerPolicy,
  ContentContainerPolicyOverrides,
  EffectiveContentContainerPolicy,
} from "../policies";
import type {
  AnyContentContainerDefinition,
  ContentContainerContentDisposal,
  ContentContainerCreateInput,
  ContentContainerErrorCode,
  ContentContainerMoveInput,
  ContentContainerPublicRecord,
  ContentContainerRecord,
  ContentContainerTranslation,
  ContentContainerTranslations,
  ContentContainerUpdateInput,
} from "../types";

import { core_content_containers } from "../../../database/content-containers";
import { core_content_drafts } from "../../../database/content-drafts";
import { core_content_follows } from "../../../database/content-follows";
import { core_content_submissions } from "../../../database/content-submissions";
import {
  contentContainerCreatedEvent,
  contentContainerDeletedEvent,
  contentContainerMovedEvent,
  contentContainerUpdatedEvent,
} from "../../../events/content-containers";
import { auditDiff } from "../../../lib/audit/diff";
import { writeAuditLog } from "../../../lib/audit/write";
import { invalidatePageCacheTags } from "../../../page-cache/store.server";
import { ContentAccessRulesError } from "../../access/errors";
import {
  expireContentAccessFamily,
  logContentAccessPageCacheFailure,
} from "../../access/server/invalidate";
import { deleteContentAccessRules } from "../../access/server/rules";
import {
  contentAccessMaintenance,
  parseContentAccessScopeRules,
  storeContentAccessRules,
} from "../../access/server/write";
import { contentContainerTag } from "../../cache";
import { ContentEngineError } from "../../errors";
import { contentLocalesMatch } from "../../locale";
import { updateContentRows } from "../../server/batch-write";
import { listContentLanguages } from "../../server/language-resolver";
import { contentDefinitionOf } from "../../server/model";
import { expireContentReads } from "../../server/page-cache";
import {
  bumpContentContainerGeneration,
  rememberContentContainerTree,
} from "../../server/public-cache";
import { deleteContentRecord } from "../../server/remove";
import { syncContentSearchContainerDependents } from "../../server/search-sync";
import { slugify } from "../../slug";
import {
  contentContainerFieldOf,
  contentContainerSourceOf,
} from "../association";
import { normalizeContentContainerColors } from "../color";
import {
  CONTENT_CONTAINER_MAX_PER_DEFINITION,
  CONTENT_CONTAINER_SLUG_MAX_LENGTH,
} from "../const";
import { ContentContainerError } from "../errors";
import {
  contentContainerPolicyFallback,
  readContentContainerPolicyOverrides,
  resolveContentContainerPolicy,
  zodContentContainerPolicyOverrides,
} from "../policies";
import {
  contentContainerAncestors,
  type ContentContainerPlacement,
  contentContainerSubtreeIds,
  orderContentContainers,
  planContentContainerCreate,
  planContentContainerDelete,
  planContentContainerMove,
} from "../tree";
import {
  contentContainerIconImages,
  discardContentContainerIcons,
  normalizeContentContainerIcons,
} from "./icons";

type ContainerRow = typeof core_content_containers.$inferSelect;

export const contentContainerSlugs = ({
  slug,
  translations,
}: Pick<ContainerRow, "slug" | "translations">): string[] => [
  slug,
  ...Object.values(translations).flatMap(translation =>
    translation.slug ? [translation.slug] : [],
  ),
];

export type ContentContainerUsageCheck = (
  tx: ContentDatabase,
  containerIds: readonly number[],
) => Promise<boolean>;

export interface ContentContainerReferencingModel {
  column: PgColumn;
  table: PgTable;
}

/** A content model that files its records in a container collection. */
export interface ContentContainerReferencingEntry extends ContentContainerReferencingModel {
  /** The container field's name, also the column's key on `model.columns`. */
  field: string;
  model: AnyContentModel;
  /** The plugin that owns the content type. */
  pluginId: string;
}

export const contentContainerReferencingModels = (
  c: Context,
  definitionId: string,
): ContentContainerReferencingEntry[] => {
  const models = c.get("core")?.contentModels ?? [];

  return models.flatMap(({ model, pluginId }) => {
    const container = contentContainerFieldOf(contentDefinitionOf(model));
    if (container?.field.definition.id !== definitionId) return [];

    const column = (model.columns as Record<string, PgColumn>)[container.name];

    return column
      ? [{ column, field: container.name, model, pluginId, table: model.table }]
      : [];
  });
};

/** How many records of one content type a container holds. */
export interface ContentContainerUsage {
  contentTypeId: string;
  count: number;
  pluginId: string;
}

/** Records deleted per round trip when a container delete takes its content with it. */
const CONTENT_DELETE_BATCH = 100;

/** The records of one content type a container delete re-filed elsewhere. */
interface MovedContainerContent {
  entry: ContentContainerReferencingEntry;
  ids: ContentId[];
}

export const contentContainerUsageFrom =
  (
    models: readonly ContentContainerReferencingModel[],
  ): ContentContainerUsageCheck =>
  async (tx, containerIds) => {
    if (containerIds.length === 0) return false;

    for (const { column, table } of models) {
      const [row] = await tx
        .select({ value: column })
        .from(table)
        .where(inArray(column, [...containerIds]))
        .limit(1);
      if (row) return true;
    }

    return false;
  };

/** The audit action of a container written by `createIn`. */
export const CONTENT_CONTAINER_CREATED_AUDIT_ACTION =
  "content.container_created";

/** Options of `createIn` on the container service. */
export interface ContentContainerCreateInOptions {
  /**
   * Who may do what in it. Every action needs an answer, so one that is missing
   * can't open the container: an audience, or `inherit` for the parent's rule
   * and then the collection's default, which may be everyone. A container is
   * never more open than its parents, whatever it says. `null` only for a
   * collection without `access`.
   *
   * An audience only lists who gets in. When a source also denies somebody,
   * work out which roles are left, or use `{ mode: "roles", roleIds: [] }`,
   * which lets nobody in.
   */
  access: ContentAccessScopeRules | null;
  /** Who creates it, for the audit log. */
  actor: ContentActor;
  /**
   * Its own publishing rules per content type, such as
   * `{ "forum.topic": { publish: "approve" } }`. What is left out inherits.
   */
  policies?: ContentContainerPolicyOverrides;
}

/** What `createIn` returns. */
export interface ContentContainerCreateInResult<TDefinition> {
  /** What to do after the commit. */
  maintenance: ContentHistoricalMaintenance;
  record: ContentContainerRecord<TDefinition>;
}

export interface ContentContainerService<
  TDefinition extends AnyContentContainerDefinition,
> {
  ancestors: (id: number) => Promise<ContentContainerRecord<TDefinition>[]>;
  children: (
    parentId: null | number,
  ) => Promise<ContentContainerRecord<TDefinition>[]>;
  create: (
    input: ContentContainerCreateInput<TDefinition>,
  ) => Promise<ContentContainerRecord<TDefinition>>;
  /**
   * Creates a container together with its access rules, publishing rules and
   * audit entries in the caller's transaction, so nobody can see it before its
   * rules apply. For trusted server code such as an import: it checks no staff
   * permission. `input` follows the same rules as `create`.
   *
   * All of it is one savepoint. After an error nothing of the container is
   * left, and `tx` stays usable.
   *
   * It emits no event and expires no cache, because the caller's transaction
   * may still roll back. Store `maintenance` with
   * `dispatchContentHistoricalMaintenance` in the same transaction, or pass it
   * to `runContentHistoricalMaintenance` after the commit.
   *
   * It only ever creates. Keep your own map of what you imported, and don't
   * call it again for a container you have: without a `slug`, the second one
   * would get the next free slug.
   *
   * It locks the collection until the caller commits, so other changes to its
   * containers wait. Keep the transaction short.
   *
   * @throws {ContentContainerError} For the tree, the slug, a value or
   * `policies`; branch on `code`.
   * @throws {ContentAccessRulesError} For `access`; branch on `code`.
   *
   * @example
   * ```ts
   * const { maintenance, record } = await forums.createIn(
   *   tx,
   *   { name: "Editors", parentId: null, slug: "editors" },
   *   {
   *     access: {
   *       view: { mode: "roles", roleIds: [editors] },
   *       read: { mode: "roles", roleIds: [editors] },
   *       create: { mode: "roles", roleIds: [editors] },
   *       comment: { mode: "roles", roleIds: [editors] },
   *       downloadAttachments: { mode: "roles", roleIds: [editors] },
   *     },
   *     actor: CONTENT_SYSTEM_ACTOR,
   *     policies: { "forum.topic": { publish: "approve" } },
   *   },
   * );
   * ```
   */
  createIn: (
    tx: ContentDatabase,
    input: ContentContainerCreateInput<TDefinition>,
    options: ContentContainerCreateInOptions,
  ) => Promise<ContentContainerCreateInResult<TDefinition>>;
  /**
   * Deletes a container. One that still holds content is refused with
   * `hasContent` unless `content` says what to do with it, and one with
   * children with `hasChildren` unless `includeChildren` applies `content` to
   * them too: `move` puts them under the target with everything in them,
   * `delete` deletes every container below and all their content.
   */
  delete: (
    id: number,
    options?: {
      content?: ContentContainerContentDisposal;
      includeChildren?: boolean;
    },
  ) => Promise<void>;
  descendantIds: (id: number) => Promise<null | number[]>;
  findById: (id: number) => Promise<ContentContainerRecord<TDefinition> | null>;
  findBySlug: (
    slug: string,
  ) => Promise<ContentContainerRecord<TDefinition> | null>;
  list: () => Promise<ContentContainerRecord<TDefinition>[]>;
  move: (
    id: number,
    input: ContentContainerMoveInput,
  ) => Promise<ContentContainerRecord<TDefinition>>;
  policies: (id: number) => Promise<ContentContainerPolicyReport>;
  toPublic: (
    record: ContentContainerRecord<TDefinition>,
    locale?: string,
  ) => ContentContainerPublicRecord<TDefinition>;
  update: (
    id: number,
    input: ContentContainerUpdateInput<TDefinition>,
  ) => Promise<ContentContainerRecord<TDefinition>>;
  updatePolicies: (
    id: number,
    overrides: unknown,
  ) => Promise<ContentContainerPolicyReport>;
  /**
   * The records filed directly in a container, per content type that has any.
   * `includeChildren` also counts those in every container below it.
   */
  usage: (
    id: number,
    options?: { includeChildren?: boolean },
  ) => Promise<ContentContainerUsage[]>;
}

export interface ContentContainerPolicyReport {
  contentTypes: {
    contentTypeId: string;
    effective: ContentContainerPolicy;
    /** What applies once this container's own overrides are taken away. */
    inherited: ContentContainerPolicy;
    pluginId: string;
    sources: EffectiveContentContainerPolicy["sources"];
  }[];
  id: number;
  overrides: ContentContainerPolicyOverrides;
}

/** Content types filed in a container collection, directly or through a relation. */
export const contentTypesInContainer = (
  c: Context,
  definitionId: string,
): { definition: AnyContentTypeDefinition; pluginId: string }[] =>
  (c.get("core")?.contentModels ?? []).flatMap(({ model, pluginId }) => {
    const definition = contentDefinitionOf(model);

    return contentContainerSourceOf(definition)?.container?.id ===
      definitionId && definition.publicWrite.enabled
      ? [{ definition, pluginId }]
      : [];
  });

const zodErrorMessage = (error: z.ZodError): string =>
  error.issues
    .map(issue =>
      issue.path.length > 0
        ? `${issue.path.join(".")}: ${issue.message}`
        : issue.message,
    )
    .join("; ");

export const contentContainerInputRefusal = (
  error: z.ZodError,
): { code: "invalidInput" | "invalidMetadata"; message: string } => ({
  code: error.issues.some(issue => issue.path[0] === "metadata")
    ? "invalidMetadata"
    : "invalidInput",
  message: zodErrorMessage(error),
});

/**
 * The server service for one container collection: list, read, create,
 * update, move and delete containers, and read or change their publishing
 * policies. The AdminCP routes use it, and it emits the
 * `content.container.*` events, so custom code calling it emits the same ones.
 * Only `createIn`, which joins the caller's transaction, emits nothing.
 * Server-only.
 *
 * `usage` decides whether a container still holds content before a delete;
 * it defaults to checking every content model that references this collection.
 *
 * @throws {ContentContainerError} With a `code` such as `notFound`,
 * `slugTaken`, `hasContent` or `invalidMetadata`.
 */
export const createContentContainerService = <
  TDefinition extends AnyContentContainerDefinition,
>(
  c: Context,
  {
    definition,
    pluginId,
    usage,
  }: {
    definition: TDefinition;
    pluginId: string;
    usage?: ContentContainerUsageCheck;
  },
): ContentContainerService<TDefinition> => {
  const definitionId = definition.id;
  const fieldNames = Object.keys(definition.fields);
  const localizedFieldNames = fieldNames.filter(
    name => definition.fields[name]?.localized === true,
  );
  const iconScope = { definition, pluginId };
  const rules = {
    hierarchy: definition.hierarchy.enabled,
    maxDepth: definition.hierarchy.maxDepth,
    mode: definition.ordering.mode,
  };
  const referencing = contentContainerReferencingModels(c, definitionId);
  const inUse = usage ?? contentContainerUsageFrom(referencing);

  const refuse = (code: ContentContainerErrorCode, message?: string): never => {
    throw new ContentContainerError({ code, definitionId, message });
  };

  const readAll = async (db: ContentDatabase): Promise<ContainerRow[]> =>
    await db
      .select()
      .from(core_content_containers)
      .where(eq(core_content_containers.definitionId, definitionId));

  /**
   * Only what a subtree walk needs, cached per collection: a public list filtered
   * by container asks for this on every request, and the full rows carry every
   * container's metadata JSON for nothing.
   */
  const readTree = async (): Promise<
    { id: number; parentId: null | number }[]
  > =>
    await rememberContentContainerTree(
      c,
      definitionId,
      async () =>
        await c
          .get("db")
          .select({
            id: core_content_containers.id,
            parentId: core_content_containers.parentId,
          })
          .from(core_content_containers)
          .where(eq(core_content_containers.definitionId, definitionId)),
    );

  const lock = async (tx: ContentDatabase): Promise<void> => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`core_content_containers:${definitionId}`}))`,
    );
  };

  const toRecord = (
    row: ContainerRow,
    depth: number,
  ): ContentContainerRecord<TDefinition> =>
    ({
      createdAt: row.createdAt,
      depth,
      id: row.id,
      metadata: Object.fromEntries(
        fieldNames.map(name => [name, row.metadata[name] ?? null]),
      ),
      name: row.name,
      parentId: row.parentId,
      position: row.position,
      slug: row.slug,
      translations: definition.localization.enabled ? row.translations : {},
      updatedAt: row.updatedAt,
    }) as ContentContainerRecord<TDefinition>;

  const ordered = (rows: readonly ContainerRow[]) =>
    orderContentContainers(rows, definition.ordering.mode).map(row =>
      toRecord(row, row.depth),
    );

  const recordOf = (
    rows: readonly ContainerRow[],
    id: number,
  ): ContentContainerRecord<TDefinition> | null =>
    ordered(rows).find(record => record.id === id) ?? null;

  const parseMetadata = (
    schema: z.ZodType,
    value: unknown,
  ): Record<string, unknown> => {
    const parsed = schema.safeParse(value ?? {});
    if (!parsed.success) {
      return refuse("invalidMetadata", zodErrorMessage(parsed.error));
    }

    return parsed.data as Record<string, unknown>;
  };

  const normalizeColors = (
    metadata: Record<string, unknown>,
  ): Record<string, unknown> =>
    normalizeContentContainerColors(definition, metadata, message =>
      refuse("invalidMetadata", message),
    );

  const normalizeSlug = (value: string): string => {
    const slug = slugify(value, CONTENT_CONTAINER_SLUG_MAX_LENGTH);
    if (slug === "") return refuse("slugEmpty");

    return slug;
  };

  const resolveSlug = (
    rows: readonly ContainerRow[],
    {
      explicit,
      from,
      self,
    }: { explicit?: string; from: string; self?: number },
  ): string => {
    const taken = new Set(
      rows.filter(row => row.id !== self).flatMap(contentContainerSlugs),
    );

    if (explicit !== undefined) {
      const slug = normalizeSlug(explicit);
      if (taken.has(slug)) refuse("slugTaken");

      return slug;
    }

    const base =
      slugify(from, CONTENT_CONTAINER_SLUG_MAX_LENGTH) || "container";
    let candidate = base;
    for (let suffix = 2; taken.has(candidate); suffix++) {
      const tail = `-${suffix}`;
      candidate = `${base.slice(0, CONTENT_CONTAINER_SLUG_MAX_LENGTH - tail.length)}${tail}`;
    }

    return candidate;
  };

  const translationMetadataSchema = definition.schemas.metadataPatch.pick(
    Object.fromEntries(localizedFieldNames.map(name => [name, true])),
  );

  const resolveTranslations = async (
    rows: readonly ContainerRow[],
    input: ContentContainerTranslations | undefined,
    { self, tx }: { self?: number; tx?: ContentDatabase } = {},
  ): Promise<ContentContainerTranslations | undefined> => {
    if (input === undefined || !definition.localization.enabled) {
      return undefined;
    }

    const { defaultLocale } = definition.localization;
    const languages = (await listContentLanguages(c, tx)).filter(
      language => language.isEnabled,
    );
    const stored = Object.entries(
      rows.find(row => row.id === self)?.translations ?? {},
    );
    const resolved: ContentContainerTranslations = {};

    for (const [requested, entry] of Object.entries(input)) {
      const language = languages.find(candidate =>
        contentLocalesMatch(candidate.locale, requested),
      );
      const kept = language
        ? undefined
        : stored.find(([locale]) => contentLocalesMatch(locale, requested));
      if (kept) {
        const [locale, translation] = kept;
        resolved[locale] = translation;
        continue;
      }
      if (!language || contentLocalesMatch(language.locale, defaultLocale)) {
        return refuse(
          "invalidLocale",
          `"${requested}" is not a translation language of this collection.`,
        );
      }

      const name = entry.name?.trim() ?? "";
      const metadata = Object.fromEntries(
        Object.entries(
          parseMetadata(translationMetadataSchema, entry.metadata ?? {}),
        ).filter(
          ([, value]) =>
            value !== null &&
            value !== undefined &&
            !(typeof value === "string" && value.trim() === ""),
        ),
      );
      const explicitSlug = entry.slug?.trim() ?? "";
      const slug =
        explicitSlug === "" && name === ""
          ? undefined
          : resolveSlug(rows, {
              explicit: explicitSlug === "" ? undefined : explicitSlug,
              from: name,
              self,
            });

      const translation: ContentContainerTranslation = {
        ...(Object.keys(metadata).length > 0 ? { metadata } : {}),
        ...(name === "" ? {} : { name }),
        ...(slug === undefined ? {} : { slug }),
      };
      if (Object.keys(translation).length > 0) {
        resolved[language.locale] = translation;
      }
    }

    return resolved;
  };

  const localeOf = (locale: string | undefined): null | string => {
    if (!locale || !definition.localization.enabled) return null;

    return contentLocalesMatch(locale, definition.localization.defaultLocale)
      ? null
      : locale;
  };

  const translationFor = (
    record: ContentContainerRecord<TDefinition>,
    locale: null | string,
  ): ContentContainerTranslation | undefined => {
    if (locale === null) return undefined;

    return Object.entries(record.translations).find(([code]) =>
      contentLocalesMatch(code, locale),
    )?.[1];
  };

  const iconsInUse = (rows: readonly ContainerRow[]): Set<string> =>
    new Set(
      rows.flatMap(row => contentContainerIconImages(definition, row.metadata)),
    );

  const applyPlacements = async (
    tx: ContentDatabase,
    placements: readonly ContentContainerPlacement[],
  ) =>
    await updateContentRows(
      tx,
      core_content_containers,
      eq(core_content_containers.definitionId, definitionId),
      "id",
      placements.map(({ id, parentId, position }) => [
        id,
        { parentId, position },
      ]),
    );

  const expire = async (mode: "hard" | "soft"): Promise<void> => {
    await bumpContentContainerGeneration(c, definitionId);
    const pages = await invalidatePageCacheTags(
      [contentContainerTag(definitionId)],
      { mode },
    );
    if (pages.status === "failed") {
      await logContentAccessPageCacheFailure(c, definitionId, pages.error);
    }
    // A move or a delete changes who may read the subtree, so everything the
    // collection's access rules decided goes too.
    if (definition.access.enabled) {
      await expireContentAccessFamily(c, {
        id: definitionId,
        kind: "container",
      });
    }
  };

  const parseInput = <TSchema extends z.ZodType>(
    schema: TSchema,
    input: unknown,
  ): z.infer<TSchema> => {
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      const { code, message } = contentContainerInputRefusal(parsed.error);

      return refuse(code, message);
    }

    return parsed.data;
  };

  const policyReport = (
    rows: readonly ContainerRow[],
    id: number,
  ): ContentContainerPolicyReport => {
    const byId = new Map(rows.map(row => [row.id, row]));
    const self = byId.get(id) ?? refuse("notFound");
    const chain = [self, ...contentContainerAncestors(rows, id).reverse()].map(
      row => ({
        id: row.id,
        policies: readContentContainerPolicyOverrides(row.policies),
      }),
    );

    return {
      contentTypes: contentTypesInContainer(c, definitionId).map(
        ({ definition: contentType, pluginId: owner }) => {
          const input = {
            contentTypeId: contentType.id,
            fallback: contentContainerPolicyFallback(contentType),
            policies: definition.policies,
          };
          const { policy, sources } = resolveContentContainerPolicy({
            ...input,
            chain,
          });

          return {
            contentTypeId: contentType.id,
            effective: policy,
            inherited: resolveContentContainerPolicy({
              ...input,
              chain: chain.slice(1),
            }).policy,
            pluginId: owner,
            sources,
          };
        },
      ),
      id,
      overrides: chain[0]?.policies ?? {},
    };
  };

  /**
   * Re-files every record of `id` in `targetId`, in the delete's transaction.
   * A structural change like a cascading foreign key, so it records no
   * revision; open live drafts follow too, or publishing one would point the
   * record back at a container that no longer exists.
   */
  const moveContainedContent = async (
    tx: ContentDatabase,
    id: number,
    targetId: number,
  ): Promise<MovedContainerContent[]> => {
    const moved: MovedContainerContent[] = [];

    for (const entry of referencing) {
      // One transaction: its connection runs one statement at a time.
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await entry.model.beforeRefile?.(c, tx, {
        columns: entry.model.columns as Record<string, PgColumn>,
        from: id,
        table: entry.table,
        to: targetId,
      });
      const rows = (await tx
        .update(entry.table)
        .set({ [entry.field]: targetId })
        .where(eq(entry.column, id))
        .returning({
          id: (entry.model.columns as Record<string, PgColumn>).id,
        })) as { id: ContentId }[];
      if (rows.length === 0) continue;

      const contentTypeId = contentDefinitionOf(entry.model).id;
      await tx
        .update(core_content_drafts)
        .set({
          values: sql`jsonb_set(${core_content_drafts.values}, ${`{${entry.field}}`}::text[], to_jsonb(${targetId}::int))`,
        })
        .where(
          and(
            eq(core_content_drafts.contentTypeId, contentTypeId),
            sql`${core_content_drafts.values} -> ${entry.field} = to_jsonb(${id}::int)`,
          ),
        );

      moved.push({ entry, ids: rows.map(row => row.id) });
    }
    // A queue is scoped to the moderators of a container.
    await tx
      .update(core_content_submissions)
      .set({ containerId: targetId })
      .where(
        and(
          eq(core_content_submissions.containerDefinitionId, definitionId),
          eq(core_content_submissions.containerId, id),
          eq(core_content_submissions.status, "pending"),
        ),
      );

    return moved;
  };

  /**
   * Deletes every record filed directly in `ids`, a page at a time, through
   * {@link deleteContentRecord} so each one leaves no search document, live
   * room or revision gap behind. Not one transaction: a failure part way
   * leaves the containers with whatever is left, and a retry carries on.
   */
  const deleteContainedContent = async (
    ids: readonly number[],
  ): Promise<void> => {
    for (const entry of referencing) {
      const primary = (entry.model.columns as Record<string, PgColumn>).id;

      for (;;) {
        const page = (await c
          .get("db")
          .select({ id: primary })
          .from(entry.table)
          .where(inArray(entry.column, [...ids]))
          .limit(CONTENT_DELETE_BATCH)) as { id: ContentId }[];
        if (page.length === 0) break;

        // Each delete removes its row or finds it already gone, so every
        // round reads fewer rows; one that cannot go throws.
        for (const { id: itemId } of page) {
          // Each delete is its own transaction, and one that fails stops the rest.
          // react-doctor-disable-next-line react-doctor/async-await-in-loop
          await deleteContentRecord(c, entry, itemId);
        }
      }
    }
  };

  interface CreateValues {
    metadata?: Record<string, unknown>;
    name: string;
    parentId?: null | number;
    position?: number;
    slug?: string;
    translations?: ContentContainerTranslations;
  }

  const parseCreate = (input: unknown): CreateValues =>
    parseInput(definition.schemas.create, input) as unknown as CreateValues;

  const createMetadata = async (
    values: CreateValues,
    db?: ContentDatabase,
  ): Promise<Record<string, unknown>> =>
    await normalizeContentContainerIcons(c, iconScope, {
      db,
      metadata: normalizeColors(
        parseMetadata(definition.schemas.metadata, values.metadata),
      ),
      previous: {},
      refuse: message => refuse("invalidIcon", message),
    });

  const insertContainer = async (
    tx: ContentDatabase,
    values: CreateValues,
    metadata: Record<string, unknown>,
    {
      languagesFrom,
      policies,
    }: {
      /** Reads the languages through this transaction, not a second connection. */
      languagesFrom?: ContentDatabase;
      policies?: ContentContainerPolicyOverrides;
    } = {},
  ): Promise<ContentContainerRecord<TDefinition>> => {
    const parentId = values.parentId ?? null;

    await lock(tx);
    const rows = await readAll(tx);
    if (rows.length >= CONTENT_CONTAINER_MAX_PER_DEFINITION) {
      refuse("limitReached");
    }

    const plan = planContentContainerCreate(
      rows,
      { parentId, position: values.position },
      rules,
    );
    if (!plan.ok) return refuse(plan.code);

    const slug = resolveSlug(rows, {
      explicit: values.slug,
      from: values.name,
    });
    const translations =
      (await resolveTranslations(rows, values.translations, {
        tx: languagesFrom,
      })) ?? {};

    await applyPlacements(tx, plan.shifted);
    const [row] = await tx
      .insert(core_content_containers)
      .values({
        definitionId,
        metadata,
        name: values.name,
        parentId,
        pluginId,
        ...(policies ? { policies } : {}),
        position: plan.position,
        slug,
        translations,
      })
      .returning();

    return recordOf([...rows, row], row.id) ?? refuse("notFound");
  };

  /** Publishing rules as they are stored: known content types, no empty entry. */
  const parsePolicies = (input: unknown): ContentContainerPolicyOverrides => {
    if (!definition.policies.enabled) return refuse("invalidPolicy");

    const parsed = zodContentContainerPolicyOverrides.safeParse(input);
    if (!parsed.success) {
      return refuse("invalidPolicy", zodErrorMessage(parsed.error));
    }
    const allowed = new Set(
      contentTypesInContainer(c, definitionId).map(
        entry => entry.definition.id,
      ),
    );
    const stranger = Object.keys(parsed.data).find(key => !allowed.has(key));
    if (stranger !== undefined) {
      return refuse(
        "invalidPolicy",
        `"${stranger}" is not a content type filed in this collection.`,
      );
    }

    return Object.fromEntries(
      Object.entries(readContentContainerPolicyOverrides(parsed.data)).filter(
        ([, value]) => Object.keys(value).length > 0,
      ),
    );
  };

  return {
    ancestors: async id => {
      const rows = await readAll(c.get("db"));
      const records = new Map(ordered(rows).map(record => [record.id, record]));

      return contentContainerAncestors(rows, id).flatMap(row => {
        const record = records.get(row.id);

        return record ? [record] : [];
      });
    },

    children: async parentId =>
      ordered(await readAll(c.get("db"))).filter(
        record => record.parentId === parentId,
      ),

    create: async input => {
      const values = parseCreate(input);
      const metadata = await createMetadata(values);
      const created = await c
        .get("db")
        .transaction(async tx => await insertContainer(tx, values, metadata));

      await expire("soft");
      await c.get("events").emit(contentContainerCreatedEvent, {
        definitionId,
        pluginId,
        containerId: created.id,
        parentId: created.parentId,
      });

      return created;
    },

    createIn: async (tx, input, { access, actor, policies }) => {
      if (
        !c
          .get("core")
          ?.contentContainers.some(
            entry =>
              entry.definition.id === definitionId &&
              entry.pluginId === pluginId,
          )
      ) {
        throw new ContentEngineError(
          `"${pluginId}" is not an installed plugin with this container collection.`,
          { contentTypeId: definitionId },
        );
      }
      if (definition.access.enabled !== (access !== null)) {
        throw new ContentAccessRulesError(
          definition.access.enabled
            ? "`access` can't be null: this collection has access rules."
            : "`access` has to be null: this collection has no access rules.",
          { code: "invalidAccess", family: definitionId },
        );
      }
      const accessRules =
        access === null
          ? null
          : parseContentAccessScopeRules(definitionId, access);
      const overrides =
        policies === undefined ? undefined : parsePolicies(policies);
      const values = parseCreate(input);

      return await tx.transaction(async inner => {
        const metadata = await createMetadata(values, inner);
        const record = await insertContainer(inner, values, metadata, {
          languagesFrom: inner,
          policies: overrides,
        });
        const scopeId = String(record.id);

        await writeAuditLog(
          c,
          {
            action: CONTENT_CONTAINER_CREATED_AUDIT_ACTION,
            actor,
            changes: auditDiff({
              after: { name: record.name, slug: record.slug },
              before: null,
            }),
            metadata: {
              ...(record.parentId === null
                ? {}
                : { parentId: record.parentId }),
              ...(overrides && Object.keys(overrides).length > 0
                ? { policies: overrides }
                : {}),
            },
            pluginId,
            target: { id: scopeId, label: record.name, type: definitionId },
          },
          inner,
        );
        if (accessRules) {
          await storeContentAccessRules(c, inner, {
            actor,
            after: accessRules,
            before: {},
            family: {
              container: definition,
              defaults: definition.access.defaults,
              id: definitionId,
              kind: "container",
              pluginId,
            },
            scopeId,
          });
        }

        return {
          maintenance: contentAccessMaintenance(
            { id: definitionId, pluginId },
            scopeId,
          ),
          record,
        };
      });
    },

    delete: async (id, { content, includeChildren = false } = {}) => {
      const target = content?.action === "move" ? content.targetId : null;
      const nested =
        content && includeChildren ? { disposal: content, rules } : undefined;
      // Children first, so their events come before their parent's.
      const removedIds = (rows: readonly ContainerRow[]): number[] =>
        nested?.disposal.action === "delete"
          ? [...contentContainerSubtreeIds(rows, id)].reverse()
          : [id];

      if (content?.action === "delete") {
        // Checked before a record goes: a refusal later would leave the
        // container empty.
        const rows = await readAll(c.get("db"));
        const plan = planContentContainerDelete(rows, id, nested);
        if (!plan.ok) refuse(plan.code);

        await deleteContainedContent(removedIds(rows));
      }

      const removed = await c.get("db").transaction(async tx => {
        await lock(tx);
        const rows = await readAll(tx);
        const plan = planContentContainerDelete(rows, id, nested);
        if (!plan.ok) return refuse(plan.code);
        const ids = removedIds(rows);

        let moved: MovedContainerContent[] = [];
        let targetRow: ContainerRow | undefined;
        if (target !== null) {
          targetRow = rows.find(candidate => candidate.id === target);
          // A container that became a link takes no content.
          const isLink =
            definition.redirectField !== undefined &&
            Boolean(targetRow?.metadata[definition.redirectField]);
          if (!targetRow || target === id || isLink) refuse("invalidTarget");

          moved = await moveContainedContent(tx, id, target);
        }
        if (await inUse(tx, ids)) refuse("hasContent");

        const byId = new Map(rows.map(row => [row.id, row]));
        const isOwn = and(
          inArray(core_content_containers.id, ids),
          eq(core_content_containers.definitionId, definitionId),
        );
        // `parentId` restricts deletes: children leave for the target first,
        // and a subtree that goes as a whole lets go of its parents.
        await applyPlacements(tx, plan.shifted);
        if (ids.length > 1) {
          await tx
            .update(core_content_containers)
            .set({ parentId: null })
            .where(isOwn);
        }
        await tx.delete(core_content_containers).where(isOwn);
        await deleteContentAccessRules(tx, definitionId, ids.map(String));
        // Its follows go with it, like a deleted record's.
        await tx
          .delete(core_content_follows)
          .where(
            and(
              eq(core_content_follows.contentTypeId, definitionId),
              inArray(core_content_follows.itemId, ids.map(String)),
            ),
          );
        const gone = new Set(ids);

        return {
          moved,
          movedChildren: plan.shifted.filter(
            placement => byId.get(placement.id)?.parentId === id,
          ),
          rows: ids.flatMap(removedId => byId.get(removedId) ?? []),
          stillUsed: iconsInUse(rows.filter(row => !gone.has(row.id))),
          targetRow,
        };
      });

      await expire("hard");
      await Promise.all(
        removed.moved.map(
          async ({ entry, ids }) =>
            await expireContentReads(c, contentDefinitionOf(entry.model), {
              ids,
              mode: "hard",
              reason: "moved",
            }),
        ),
      );
      if (removed.targetRow && removed.moved.length > 0) {
        // The moved records carry the old container's name and URL in their
        // search documents.
        await syncContentSearchContainerDependents(c, {
          container: removed.targetRow,
          containerType: definitionId,
        });
      }
      for (const child of removed.movedChildren) {
        // In order, each after the one before.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await c.get("events").emit(contentContainerMovedEvent, {
          definitionId,
          pluginId,
          containerId: child.id,
          fromParentId: id,
          parentId: child.parentId,
          position: child.position,
        });
      }
      for (const row of removed.rows) {
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        await c.get("events").emit(contentContainerDeletedEvent, {
          definitionId,
          pluginId,
          containerId: row.id,
          parentId: row.parentId,
        });
      }
      // Last: a storage failure must not leave stale caches behind.
      await discardContentContainerIcons(
        c,
        iconScope,
        removed.rows.flatMap(row =>
          contentContainerIconImages(definition, row.metadata),
        ),
        removed.stillUsed,
      );
    },

    descendantIds: async id => {
      const rows = await readTree();
      if (!rows.some(row => row.id === id)) return null;

      return [...contentContainerSubtreeIds(rows, id)];
    },

    findById: async id => {
      if (!Number.isSafeInteger(id) || id <= 0) return null;
      const rows = await readAll(c.get("db"));

      return recordOf(rows, id);
    },

    findBySlug: async slug => {
      const rows = await readAll(c.get("db"));
      const row = rows.find(candidate =>
        // Each container has only its own slugs, one per language.
        // react-doctor-disable-next-line react-doctor/js-set-map-lookups
        contentContainerSlugs(candidate).includes(slug),
      );

      return row ? recordOf(rows, row.id) : null;
    },

    list: async () => ordered(await readAll(c.get("db"))),

    usage: async (id, { includeChildren = false } = {}) => {
      const rows = await readAll(c.get("db"));
      if (!rows.some(row => row.id === id)) refuse("notFound");
      const ids = includeChildren
        ? [...contentContainerSubtreeIds(rows, id)]
        : [id];

      const counts = await Promise.all(
        referencing.map(async ({ column, model, pluginId: owner, table }) => {
          const [row] = await c
            .get("db")
            .select({ count: count() })
            .from(table)
            .where(inArray(column, ids));

          return {
            contentTypeId: contentDefinitionOf(model).id,
            count: row.count,
            pluginId: owner,
          };
        }),
      );

      return counts.filter(entry => entry.count > 0);
    },

    move: async (id, input) => {
      const { parentId, position } = parseInput(
        definition.schemas.move,
        input,
      ) as unknown as ContentContainerMoveInput;

      const { changed, from, moved } = await c
        .get("db")
        .transaction(async tx => {
          await lock(tx);
          const rows = await readAll(tx);
          const plan = planContentContainerMove(
            rows,
            { id, parentId, position },
            rules,
          );
          if (!plan.ok) return refuse(plan.code);

          const before = rows.find(row => row.id === id) ?? refuse("notFound");
          await applyPlacements(tx, plan.placements);
          const placed = new Map(plan.placements.map(item => [item.id, item]));
          const after = rows.map(row => {
            const placement = placed.get(row.id);

            return placement ? { ...row, ...placement } : row;
          });

          return {
            changed: plan.placements.length > 0,
            from: before.parentId,
            moved: recordOf(after, id) ?? refuse("notFound"),
          };
        });

      if (!changed) return moved;

      await expire("soft");
      await c.get("events").emit(contentContainerMovedEvent, {
        definitionId,
        pluginId,
        containerId: moved.id,
        fromParentId: from,
        parentId: moved.parentId,
        position: moved.position,
      });

      return moved;
    },

    toPublic: (record, locale) => {
      const translation = translationFor(record, localeOf(locale));

      return {
        depth: record.depth,
        id: record.id,
        metadata: Object.fromEntries(
          definition.publicApi.fields.map(name => [
            name,
            translation?.metadata?.[name] ??
              (record.metadata as Record<string, unknown>)[name] ??
              null,
          ]),
        ),
        name: translation?.name ?? record.name,
        parentId: record.parentId,
        position: record.position,
        slug: translation?.slug ?? record.slug,
      } as ContentContainerPublicRecord<TDefinition>;
    },

    policies: async id => {
      if (!definition.policies.enabled) return refuse("invalidPolicy");

      return policyReport(await readAll(c.get("db")), id);
    },

    updatePolicies: async (id, input) => {
      const overrides = parsePolicies(input);

      const { changed, parentId, report } = await c
        .get("db")
        .transaction(async tx => {
          await lock(tx);
          const rows = await readAll(tx);
          const row = rows.find(candidate => candidate.id === id);
          if (!row) return refuse("notFound");

          const changed = !isDeepStrictEqual(
            readContentContainerPolicyOverrides(row.policies),
            overrides,
          );
          if (changed) {
            await tx
              .update(core_content_containers)
              .set({ policies: overrides, updatedAt: new Date() })
              .where(
                and(
                  eq(core_content_containers.id, id),
                  eq(core_content_containers.definitionId, definitionId),
                ),
              );
          }

          return {
            changed,
            parentId: row.parentId,
            report: policyReport(
              rows.map(candidate =>
                candidate.id === id
                  ? { ...candidate, policies: overrides }
                  : candidate,
              ),
              id,
            ),
          };
        });

      if (changed) {
        await expire("soft");
        await c.get("events").emit(contentContainerUpdatedEvent, {
          definitionId,
          pluginId,
          changedFields: ["policies"],
          containerId: id,
          parentId,
        });
      }

      return report;
    },

    update: async (id, input) => {
      const values = parseInput(definition.schemas.update, input) as {
        metadata?: Record<string, unknown>;
        name?: string;
        slug?: string;
        translations?: ContentContainerTranslations;
      };
      const patch =
        values.metadata === undefined
          ? undefined
          : parseMetadata(definition.schemas.metadataPatch, values.metadata);

      const { changedFields, discarded, record, slugChanged, stillUsed } =
        await c.get("db").transaction(async tx => {
          await lock(tx);
          const rows = await readAll(tx);
          const row = rows.find(candidate => candidate.id === id);
          if (!row) return refuse("notFound");

          const slug =
            values.slug === undefined
              ? row.slug
              : resolveSlug(rows, {
                  explicit: values.slug,
                  from: row.name,
                  self: id,
                });
          const metadata = patch
            ? await normalizeContentContainerIcons(c, iconScope, {
                db: tx,
                metadata: normalizeColors(
                  parseMetadata(definition.schemas.metadata, {
                    ...Object.fromEntries(
                      Object.entries(row.metadata).filter(([key]) =>
                        Object.hasOwn(definition.fields, key),
                      ),
                    ),
                    ...patch,
                  }),
                ),
                previous: row.metadata,
                refuse: message => refuse("invalidIcon", message),
              })
            : row.metadata;
          const name = values.name ?? row.name;
          const translations =
            (await resolveTranslations(
              rows.map(candidate =>
                candidate.id === id ? { ...candidate, slug } : candidate,
              ),
              values.translations,
              { self: id },
            )) ?? row.translations;
          const translationsChanged = !isDeepStrictEqual(
            translations,
            row.translations,
          );

          const changed = [
            ...(name === row.name ? [] : ["name"]),
            ...(slug === row.slug ? [] : ["slug"]),
            ...(translationsChanged ? ["translations"] : []),
            ...Object.keys(patch ?? {}).filter(
              key =>
                JSON.stringify(row.metadata[key] ?? null) !==
                JSON.stringify(metadata[key] ?? null),
            ),
          ];

          const [updated] =
            changed.length === 0
              ? [row]
              : await tx
                  .update(core_content_containers)
                  .set({
                    metadata,
                    name,
                    slug,
                    translations,
                    updatedAt: new Date(),
                  })
                  .where(
                    and(
                      eq(core_content_containers.id, id),
                      eq(core_content_containers.definitionId, definitionId),
                    ),
                  )
                  .returning();

          const after = rows.map(candidate =>
            candidate.id === id ? updated : candidate,
          );
          const kept = new Set(
            contentContainerIconImages(definition, metadata),
          );

          return {
            changedFields: changed,
            discarded: contentContainerIconImages(
              definition,
              row.metadata,
            ).filter(url => !kept.has(url)),
            record: recordOf(after, id) ?? refuse("notFound"),
            slugChanged:
              JSON.stringify(contentContainerSlugs(updated)) !==
              JSON.stringify(contentContainerSlugs(row)),
            stillUsed: iconsInUse(after),
          };
        });

      if (changedFields.length > 0) {
        await expire(slugChanged ? "hard" : "soft");
        await c.get("events").emit(contentContainerUpdatedEvent, {
          definitionId,
          pluginId,
          changedFields,
          containerId: record.id,
          parentId: record.parentId,
        });
      }

      if (
        changedFields.includes("name") ||
        changedFields.includes("slug") ||
        changedFields.includes("translations")
      ) {
        await syncContentSearchContainerDependents(c, {
          container: record,
          containerType: definitionId,
        });
      }
      // Last: a storage failure must not leave stale caches behind.
      await discardContentContainerIcons(c, iconScope, discarded, stillUsed);

      return record;
    },
  };
};
