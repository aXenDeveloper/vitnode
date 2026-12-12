import type {
  PgColumn,
  PgTableWithColumns,
  TableConfig,
} from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, getColumns, getColumnTable, inArray } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";

import type { FilterReason } from "../../lib/moderation/spam/const";
import type { SpamCheckInput } from "../../models/spam";
import type { ContentAccessAction } from "../access/policy";
import type { ContentAccessScopeRef } from "../access/server/source";
import type { ContentSubmissionRow } from "../approvals/server/submissions";
import type { EffectiveContentContainerPolicy } from "../containers/policies";
import type { ContentRecordContainer } from "../containers/server/policy";
import type { ContentId, ContentIdOf } from "../ids";
import type {
  AnyContentTypeDefinition,
  ContentPublicationStatus,
  ContentPublicCreateInput,
  ContentPublicUpdateBody,
  ContentPublicWriteRecord,
} from "../types";
import type { AnyContentModel, ContentModel } from "./model";
import type { ContentPublicWriteActor } from "./public-write-authorization";
import type { ContentDatabase } from "./service";

import { core_files } from "../../database/files";
import { decideContentAccessForScopes } from "../access/server/decide";
import {
  contentRecordHasFile,
  richTextFileIdsOf,
} from "../access/server/files";
import {
  contentAccessScopesForValues,
  contentAccessSourceOf,
  contentRecordAccessScopes,
} from "../access/server/source";
import {
  emitContentApprovalSubmitted,
  findLatestContentSubmission,
  findPendingContentSubmission,
  openContentSubmission,
  refreshContentSubmissionValues,
  toContentApprovalState,
} from "../approvals/server/submissions";
import {
  CONTENT_PERMISSIONS,
  CONTENT_PUBLIC_WRITE_ISSUE_CODES,
} from "../const";
import {
  ContentContainerAssignmentError,
  contentContainerSourceOf,
} from "../containers/association";
import {
  canModerateContent,
  effectiveContentPolicy,
  resolveContentRowContainer,
  resolveContentWriteContainer,
} from "../containers/server/policy";
import {
  ContentEngineError,
  ContentPublicWriteDenied,
  ContentPublicWriteInputError,
  ContentVersionConflict,
} from "../errors";
import { contentIdKey, requireContentId } from "../ids";
import { isContentReferenceCollection } from "../paths";
import {
  autoFollowContentThreadRoot,
  emitContentAutoFollow,
} from "./auto-follow";
import { contentThreadRootsClosedTo } from "./content-actions-access";
import { ContentFilteredError, runContentFilters } from "./filters";
import { canViewHiddenContentRecord } from "./hidden-access";
import {
  authorizeContentPublicWrite,
  contentPublicWriteRefusal,
  resolveContentPublicWriteActor,
} from "./public-write-authorization";
import { publicationMethods } from "./publication";
import { ContentThreadPlacementError } from "./thread";
import { isContentBaseRowPublic } from "./visibility";
import {
  contentEditorialWriteEffects,
  contentPlainWriteEffects,
} from "./write-effects";

export interface ContentPublicWriteService<TDefinition> {
  create: (
    values: ContentPublicCreateInput<TDefinition>,
  ) => Promise<ContentPublicWriteRecord<TDefinition>>;
  findEditable: (
    id: ContentIdOf<TDefinition>,
  ) => Promise<ContentPublicWriteRecord<TDefinition>>;
  update: (
    id: ContentIdOf<TDefinition>,
    body: ContentPublicUpdateBody<TDefinition>,
  ) => Promise<ContentPublicWriteRecord<TDefinition>>;
}

export interface ContentPublicationPolicyInput {
  actor: ContentPublicWriteActor;
  c: Context;
  container: ContentRecordContainer | null;
  definition: AnyContentTypeDefinition;
  operation: "create";
  pluginId: string;
}

export interface ContentPublicationDecision {
  /** The record waits for a moderator: it is stored as a draft with a submission. */
  approval: boolean;
  policy: EffectiveContentContainerPolicy | null;
  status: ContentPublicationStatus;
}

/**
 * How a member's new record is published - decided on the server from the
 * container it is filed in, never from the payload.
 *
 * Without container policies it is the content type's own
 * `publicWrite.create.status`. With them, `publish: "approve"` stores a draft
 * and opens a submission, unless the author may approve in that container.
 */
export const resolveContentPublicationPolicy = async ({
  c,
  container,
  definition,
  pluginId,
}: ContentPublicationPolicyInput): Promise<ContentPublicationDecision> => {
  const policy = effectiveContentPolicy(definition, container);
  if (!policy) {
    return {
      approval: false,
      policy: null,
      status: definition.publicWrite.create.status,
    };
  }

  const can = async (permission: string) =>
    await canModerateContent(c, {
      container,
      definition,
      permission,
      pluginId,
    });

  if (
    policy.policy.create === "moderators" &&
    !(await can(CONTENT_PERMISSIONS.edit))
  ) {
    throw new ContentPublicWriteDenied({
      contentTypeId: definition.id,
      issue: CONTENT_PUBLIC_WRITE_ISSUE_CODES.moderatorsOnly,
      reason: "forbidden",
    });
  }

  if (
    policy.policy.publish === "immediate" ||
    (await can(CONTENT_PERMISSIONS.approve))
  ) {
    return { approval: false, policy, status: "published" };
  }

  return { approval: true, policy, status: "draft" };
};

/**
 * The service behind a content type's public-write routes, for a plugin's own
 * write route with the same ownership, authorization and effects. Acts as the
 * user session of `c`. `create` and `update` run the same write effects as the
 * generated routes (events, search) after the commit; an owner's edit that
 * needs review becomes a proposal and runs none of them. Server-only.
 *
 * @throws From its methods: `ContentPublicWriteDenied` for an unauthenticated,
 * forbidden or missing request (also `notFound` when `create`/`update` is off,
 * or `create` has no `ownerField`); `ContentPublicWriteInputError` for an
 * invalid relation target or container placement; a `ZodError` for invalid
 * values; `ContentVersionConflict` for a stale `expectedVersion`.
 */
export const createContentPublicWriteService = <
  TDefinition extends AnyContentTypeDefinition,
>({
  c,
  model,
  pluginId,
}: {
  c: Context;
  model: ContentModel<TDefinition>;
  pluginId: string;
}): ContentPublicWriteService<TDefinition> => {
  const { definition } = model;
  const { publicWrite } = definition;
  const contentTypeId = definition.id;
  const editorial = definition.editorial.enabled;
  const ownerField = publicWrite.ownerField;
  const schemas = model.schemas.publicWrite;
  const table: PgTableWithColumns<TableConfig> = model.table;
  const columns = model.columns as Record<string, PgColumn>;
  const containerSource = contentContainerSourceOf(definition);

  const readable = [
    ...new Set([...publicWrite.create.fields, ...publicWrite.update.fields]),
  ];
  const collectionFields = readable.filter(name =>
    isContentReferenceCollection(definition.fields[name]),
  );

  const deny = (
    reason: ContentPublicWriteDenied["reason"],
    issue: ContentPublicWriteDenied["issue"] = null,
  ) => new ContentPublicWriteDenied({ contentTypeId, issue, reason });

  /**
   * The filter stage: word filter, new-member link rules and the spam
   * service, before the transaction. A refusal throws; `moderation` says the
   * write goes to the approval queue, and why.
   */
  const filterWrite = async (
    values: Record<string, unknown>,
  ): Promise<{
    moderation: null | {
      filterReasons: FilterReason[];
      spamCheck: null | SpamCheckInput;
    };
    values: Record<string, unknown>;
  }> => {
    const outcome = await runContentFilters(c, { definition, values });
    if (outcome.action === "reject") {
      throw new ContentFilteredError({ contentTypeId, issues: outcome.issues });
    }

    return {
      moderation:
        outcome.action === "moderate"
          ? { filterReasons: outcome.reasons, spamCheck: outcome.spamCheck }
          : null,
      values: outcome.values,
    };
  };

  const accessModel = model as unknown as AnyContentModel;
  // A reply is written under its parent's `comment` rule; anything else needs
  // to read the scope it is written into.
  const writeAction = (): ContentAccessAction =>
    contentAccessSourceOf(c, accessModel)?.kind === "parent"
      ? "comment"
      : "read";

  /**
   * The access rules of the scopes a write lands in, decided from the
   * database for this request - so a role taken away a moment ago is already
   * gone, whatever form the member still has open. A scope they may not even
   * see is a 404, like a record that does not exist.
   */
  const assertWriteAccess = async (
    scopes: ContentAccessScopeRef[] | null | undefined,
  ): Promise<void> => {
    if (!scopes) throw deny("notFound");
    if (scopes.length === 0) return;

    const action = writeAction();
    const decision = await decideContentAccessForScopes(c, { action, scopes });
    if (decision.allowed) return;

    const visible = await decideContentAccessForScopes(c, {
      action: "view",
      scopes,
    });
    throw visible.allowed
      ? deny("forbidden", CONTENT_PUBLIC_WRITE_ISSUE_CODES.accessDenied)
      : deny("notFound");
  };

  /**
   * A reply under a closed root - a closed forum topic - is refused, unless
   * the member is a moderator who may still comment there.
   */
  const assertThreadRootOpen = async (
    values: Record<string, unknown>,
  ): Promise<void> => {
    if (!definition.thread.enabled) return;
    const root = values[definition.thread.rootField];
    if (root === null || root === undefined) return;

    const closedTo = await contentThreadRootsClosedTo(c, definition, [
      root as ContentId,
    ]);
    if (closedTo.has(contentIdKey(root as ContentId))) {
      throw deny("forbidden", CONTENT_PUBLIC_WRITE_ISSUE_CODES.closed);
    }
  };

  const requireActor = (): ContentPublicWriteActor => {
    const actor = resolveContentPublicWriteActor(c);
    if (!actor) throw deny("unauthenticated");

    return actor;
  };

  const editorialService = () => {
    const build = model.editorialService;
    if (!build) {
      throw new ContentEngineError(
        "This content type has no editorial workflow.",
        {
          contentTypeId,
        },
      );
    }

    return build(c, { pluginId });
  };

  const relationTargets = new Map<string, null | PgColumn>();
  const relationTargetOf = (field: string): null | PgColumn => {
    const cached = relationTargets.get(field);
    if (cached !== undefined) return cached;

    const fieldValue = definition.fields[field];
    const junction = model.advancedTables.junctions[field];
    const own = columns[field] as PgColumn | undefined;
    const references = getTableConfig(
      (isContentReferenceCollection(fieldValue) ? junction : table) as never,
    ).foreignKeys.map(foreignKey => foreignKey.reference());
    const reference = references.find(candidate =>
      candidate.columns.some(column =>
        isContentReferenceCollection(fieldValue)
          ? column.name === "relatedItemId"
          : column === own || column.name === own?.name,
      ),
    );
    const resolved = reference?.foreignColumns[0] ?? null;
    relationTargets.set(field, resolved);

    return resolved;
  };

  const assertPublicRelationTargets = async (
    tx: ContentDatabase,
    values: Record<string, unknown>,
  ): Promise<void> => {
    for (const [field, value] of Object.entries(values)) {
      if (definition.fields[field]?.kind !== "relation") continue;

      const ids = (
        Array.isArray(value)
          ? value
          : value === null || value === undefined
            ? []
            : [value]
      ) as ContentId[];
      if (ids.length === 0) continue;

      const target = relationTargetOf(field);
      if (!target) {
        throw new ContentEngineError(
          `The relation "${field}" has no foreign key to check its targets against.`,
          { contentTypeId },
        );
      }
      const targetTable = getColumnTable(target);
      const targetColumns = getColumns(targetTable) as Record<string, PgColumn>;

      const rows: Record<string, unknown>[] = await tx
        .select({
          id: target,
          publishedAt: targetColumns.publishedAt,
          status: targetColumns.status,
          ...(targetColumns.hiddenAt
            ? { hiddenAt: targetColumns.hiddenAt }
            : {}),
          ...(targetColumns.deletedAt
            ? { deletedAt: targetColumns.deletedAt }
            : {}),
        })
        .from(targetTable)
        .where(inArray(target, ids));

      const reachable = new Set(
        rows
          .filter(row => isContentBaseRowPublic(row))
          .map(row => contentIdKey(row.id as ContentId)),
      );
      const rootTarget =
        field === definition.thread.rootField
          ? definition.fields[field]
          : undefined;
      if (rootTarget?.kind === "relation" && !rootTarget.self) {
        const contentTypeId = rootTarget.target().id;
        const hiddenIds = rows
          .filter(
            row =>
              !reachable.has(contentIdKey(row.id as ContentId)) &&
              isContentBaseRowPublic({ ...row, hiddenAt: null }),
          )
          .map(row => row.id as ContentId);
        const viewable = await Promise.all(
          hiddenIds.map(async itemId =>
            canViewHiddenContentRecord(c, { contentTypeId, itemId }),
          ),
        );
        hiddenIds.forEach((id, index) => {
          if (viewable[index]) reachable.add(contentIdKey(id));
        });
      }
      if (ids.every(id => reachable.has(contentIdKey(id)))) continue;

      throw new ContentPublicWriteInputError({
        contentTypeId,
        field,
        message:
          ids.length === 1
            ? "The selected record is not available."
            : "One of the selected records is not available.",
      });
    }
  };

  const assertRichTextFileOrigins = async (
    tx: ContentDatabase,
    values: Record<string, unknown>,
    { itemId, userId }: { itemId?: ContentId; userId: number },
  ): Promise<void> => {
    for (const [field, value] of Object.entries(values)) {
      if (definition.fields[field]?.kind !== "richText") continue;

      const ids = [...richTextFileIdsOf(value)];
      if (ids.length === 0) continue;

      const owned = new Set(
        (
          await tx
            .select({ id: core_files.id })
            .from(core_files)
            .where(
              and(inArray(core_files.id, ids), eq(core_files.userId, userId)),
            )
        ).map(row => row.id),
      );

      for (const fileId of ids) {
        if (owned.has(fileId)) continue;
        if (
          itemId !== undefined &&
          (await contentRecordHasFile(c, accessModel, itemId, fileId))
        ) {
          continue;
        }

        throw new ContentPublicWriteInputError({
          contentTypeId,
          field,
          message: "The document references a file that is not available.",
        });
      }
    }
  };

  const asInputError = async <T>(run: () => Promise<T>): Promise<T> => {
    try {
      return await run();
    } catch (error) {
      if (
        !(error instanceof ContentContainerAssignmentError) &&
        !(error instanceof ContentThreadPlacementError)
      ) {
        throw error;
      }

      throw new ContentPublicWriteInputError({
        contentTypeId,
        field: error.field,
        message: error.detail,
      });
    }
  };

  const lockSelection = (): Record<string, PgColumn> => ({
    createdAt: columns.createdAt,
    id: columns.id,
    publishedAt: columns.publishedAt,
    status: columns.status,
    updatedAt: columns.updatedAt,
    ...(editorial ? { version: columns.version } : {}),
    ...(ownerField === null ? {} : { [ownerField]: columns[ownerField] }),
    ...(definition.visibility.enabled ? { hiddenAt: columns.hiddenAt } : {}),
    ...(columns.deletedAt ? { deletedAt: columns.deletedAt } : {}),
    ...(containerSource && columns[containerSource.name]
      ? { [containerSource.name]: columns[containerSource.name] }
      : {}),
  });

  const lockRow = async (
    tx: ContentDatabase,
    id: ContentId,
  ): Promise<null | Record<string, unknown>> => {
    const [row] = await tx
      .select(lockSelection())
      .from(table)
      .where(eq(columns.id, id))
      .limit(1)
      .for("update");

    return row ?? null;
  };

  const valuesOf = async (
    row: Record<string, unknown>,
  ): Promise<Record<string, unknown>> => {
    const id = requireContentId(definition.idStrategy, row.id, contentTypeId);
    const collections =
      collectionFields.length > 0
        ? await model
            .service(c)
            .advancedFields(id as ContentIdOf<TDefinition>, collectionFields)
        : {};

    return Object.fromEntries(
      readable.map(name => [name, collections[name] ?? row[name] ?? null]),
    );
  };

  const toRecord = async (
    row: Record<string, unknown>,
    approval: ContentSubmissionRow | null = null,
  ): Promise<ContentPublicWriteRecord<TDefinition>> => {
    const id = requireContentId(definition.idStrategy, row.id, contentTypeId);
    const slugField = definition.publicApi.slugField;
    const slug = slugField ? row[slugField] : null;

    return {
      approval: approval ? toContentApprovalState(approval) : null,
      id,
      publishedAt: (row.publishedAt as Date | null | undefined) ?? null,
      slug: typeof slug === "string" ? slug : null,
      status: row.status as ContentPublicationStatus,
      values: await valuesOf(row),
      ...(editorial ? { version: row.version as number } : {}),
    } as unknown as ContentPublicWriteRecord<TDefinition>;
  };

  /** The submission an author should see: a pending one, or a rejection nothing replaced. */
  const visibleSubmission = async (
    id: ContentId,
  ): Promise<ContentSubmissionRow | null> => {
    const latest = await findLatestContentSubmission(
      c.get("db"),
      definition,
      id,
    );

    return latest?.status === "pending" || latest?.status === "rejected"
      ? latest
      : null;
  };

  const authorize = async (
    tx: ContentDatabase,
    actor: ContentPublicWriteActor,
    row: null | Record<string, unknown>,
  ) => {
    if (!row) throw deny("notFound");

    await assertWriteAccess(
      (
        await contentRecordAccessScopes(c, accessModel, [row.id as ContentId])
      ).get(contentIdKey(row.id as ContentId)),
    );

    const container = await resolveContentRowContainer(c, tx, definition, row);
    const policy = effectiveContentPolicy(definition, container);
    const decision = await authorizeContentPublicWrite(c, {
      action: "update",
      actor,
      container,
      definition,
      pluginId,
      policy,
      row,
    });
    if (!decision.allowed) {
      throw deny(
        contentPublicWriteRefusal(row),
        decision.reason === "editWindowClosed" &&
          contentPublicWriteRefusal(row) === "forbidden"
          ? CONTENT_PUBLIC_WRITE_ISSUE_CODES.editWindowClosed
          : null,
      );
    }

    return { container, policy, row, via: decision.via };
  };

  const canApprove = async (container: ContentRecordContainer | null) =>
    await canModerateContent(c, {
      container,
      definition,
      permission: CONTENT_PERMISSIONS.approve,
      pluginId,
    });

  /**
   * After an applied write to a record that is not public yet: a pending
   * create follows the draft, and a draft in an approval container that has
   * no pending submission is (re)submitted.
   */
  const syncDraftSubmission = async (
    tx: ContentDatabase,
    {
      actor,
      container,
      policy,
      moderation,
      row,
      via,
    }: {
      actor: ContentPublicWriteActor;
      container: ContentRecordContainer | null;
      moderation: Awaited<ReturnType<typeof filterWrite>>["moderation"];
      policy: EffectiveContentContainerPolicy | null;
      row: Record<string, unknown>;
      via: "moderator" | "owner";
    },
  ): Promise<null | { replaced: null | number; row: ContentSubmissionRow }> => {
    if (row.status === "published") return null;

    const id = row.id as ContentId;
    const pending = await findPendingContentSubmission(tx, definition, id, {
      lock: true,
    });
    if (pending) {
      await refreshContentSubmissionValues(
        tx,
        pending.id,
        await valuesOf(row),
        via === "owner"
          ? {
              filterReasons: moderation?.filterReasons ?? null,
              spamCheck: moderation?.spamCheck ?? pending.spamCheck,
            }
          : undefined,
      );

      return null;
    }
    if (!policy) return null;
    if (via !== "owner" || policy.policy.publish !== "approve") return null;
    if (await canApprove(container)) return null;

    return await openContentSubmission(c, tx, {
      authorId: actor.userId,
      container,
      definition,
      itemId: id,
      kind: "create",
      pluginId,
      values: await valuesOf(row),
    });
  };

  const announce = async (
    opened: null | { replaced: null | number; row: ContentSubmissionRow },
  ): Promise<void> => {
    if (opened) await emitContentApprovalSubmitted(c, opened);
  };

  return {
    create: async values => {
      if (!publicWrite.create.enabled || ownerField === null) {
        throw deny("notFound");
      }
      const actor = requireActor();
      const { moderation, values: parsed } = await filterWrite(
        schemas.create.parse(values),
      );
      const stamped = { ...parsed, [ownerField]: actor.userId };

      const prepare = async (tx: ContentDatabase) => {
        await assertPublicRelationTargets(tx, parsed);
        await assertRichTextFileOrigins(tx, parsed, { userId: actor.userId });
        await assertWriteAccess(
          await contentAccessScopesForValues(c, accessModel, parsed),
        );
        await assertThreadRootOpen(parsed);
        const container = await asInputError(
          async () =>
            await resolveContentWriteContainer(c, tx, definition, parsed),
        );
        const resolved = await resolveContentPublicationPolicy({
          actor,
          c,
          container,
          definition,
          operation: "create",
          pluginId,
        });
        // A write the filters flagged waits for a moderator instead of going
        // live - in the approval queue even where its container asks for none.
        const decision: ContentPublicationDecision =
          moderation && resolved.status === "published"
            ? { ...resolved, approval: true, status: "draft" }
            : resolved;

        return { container, decision };
      };

      const submit = async (
        tx: ContentDatabase,
        row: Record<string, unknown>,
        container: ContentRecordContainer | null,
      ) =>
        await openContentSubmission(c, tx, {
          authorId: actor.userId,
          container,
          definition,
          itemId: row.id as ContentId,
          kind: "create",
          pluginId,
          values: await valuesOf(row),
          ...moderation,
        });

      if (editorial) {
        const service = editorialService();
        const { autoFollow, created, opened, published } = await c
          .get("db")
          .transaction(async tx => {
            const { container, decision } = await prepare(tx);
            const created = await asInputError(
              async () =>
                await service.create(stamped as never, {
                  actor,
                  tx,
                }),
            );
            const published =
              decision.status === "published"
                ? await service.publish(created.row.id as never, { actor, tx })
                : null;
            const opened = decision.approval
              ? await submit(tx, created.row, container)
              : null;
            const autoFollow =
              published || opened
                ? await autoFollowContentThreadRoot(c, tx, {
                    definition,
                    row: created.row,
                    userId: actor.userId,
                  })
                : null;

            return { autoFollow, created, opened, published };
          });

        await contentEditorialWriteEffects(c, model, {
          outcomes: [created, published],
          pluginId,
        });
        await announce(opened);
        await emitContentAutoFollow(c, autoFollow);

        return await toRecord(published?.row ?? created.row, opened?.row);
      }

      const service = model.service(c);
      const { autoFollow, opened, row, status } = await c
        .get("db")
        .transaction(async tx => {
          const { container, decision } = await prepare(tx);
          const created = await asInputError(
            async () => await service.create(stamped as never, { tx }),
          );
          // A published reply, or one now waiting for a moderator, counts as
          // replying; a plain draft does not.
          const follow = async () =>
            await autoFollowContentThreadRoot(c, tx, {
              definition,
              row: created,
              userId: actor.userId,
            });
          if (decision.status !== "published") {
            const opened = decision.approval
              ? await submit(tx, created, container)
              : null;

            return {
              autoFollow: opened ? await follow() : null,
              opened,
              row: created,
              status: decision.status,
            };
          }

          const result = await publicationMethods(definition, service).publish(
            created.id as never,
            { tx },
          );

          return {
            autoFollow: await follow(),
            opened: null,
            row: result?.row ?? created,
            status: decision.status,
          };
        });

      await contentPlainWriteEffects(c, model, {
        operation: "create",
        pluginId,
        published: status === "published",
        row,
      });
      await announce(opened);
      await emitContentAutoFollow(c, autoFollow);

      return await toRecord(row, opened?.row);
    },

    findEditable: async id => {
      if (!publicWrite.update.enabled) throw deny("notFound");
      const actor = requireActor();

      const [row] = await c
        .get("db")
        .select(lockSelection())
        .from(table)
        .where(eq(columns.id, id))
        .limit(1);
      await authorize(c.get("db"), actor, row ?? null);

      const full = await model.service(c).findById(id);
      if (!full) throw deny("notFound");

      return await toRecord(full, await visibleSubmission(id));
    },

    update: async (id, body) => {
      if (!publicWrite.update.enabled) throw deny("notFound");
      const actor = requireActor();
      const { expectedVersion, values: submitted } = schemas.updateBody.parse(
        body,
      ) as {
        expectedVersion?: number;
        values: Record<string, unknown>;
      };
      const { moderation, values } = await filterWrite(submitted);

      /**
       * An owner's edit of a published record in a container that reviews
       * edits becomes a proposal. The live row - and its version - stay as
       * they are until a moderator approves.
       */
      const propose = async (
        tx: ContentDatabase,
        {
          container,
          row,
        }: {
          container: ContentRecordContainer | null;
          row: Record<string, unknown>;
        },
      ) => {
        if (editorial && (expectedVersion ?? 0) !== row.version) {
          throw new ContentVersionConflict({
            contentTypeId,
            currentVersion: row.version as number,
            expectedVersion: expectedVersion ?? 0,
            itemId: id,
          });
        }

        const full = await model.service(c).findById(id);
        if (!full) throw deny("notFound");
        const base = await valuesOf(full);
        const proposed = Object.fromEntries(
          publicWrite.update.fields.map(name => [
            name,
            Object.hasOwn(values, name) ? values[name] : (base[name] ?? null),
          ]),
        );

        const opened = await openContentSubmission(c, tx, {
          authorId: actor.userId,
          baseUpdatedAt: row.updatedAt as Date,
          baseValues: base,
          baseVersion: editorial ? (row.version as number) : null,
          container,
          definition,
          itemId: id,
          kind: "edit",
          pluginId,
          values: proposed,
          ...moderation,
        });

        return { full, opened };
      };

      const needsReview = async ({
        container,
        policy,
        row,
        via,
      }: Awaited<ReturnType<typeof authorize>>) =>
        via === "owner" &&
        row.status === "published" &&
        // An edit the filters flagged is a proposal wherever it is filed.
        (moderation !== null ||
          (policy?.policy.edits === "approve" &&
            !(await canApprove(container))));

      if (editorial) {
        const service = editorialService();
        const result = await c.get("db").transaction(async tx => {
          const access = await authorize(tx, actor, await lockRow(tx, id));
          await assertPublicRelationTargets(tx, values);
          await assertRichTextFileOrigins(tx, values, {
            itemId: id,
            userId: actor.userId,
          });
          await assertWriteAccess(
            await contentAccessScopesForValues(c, accessModel, values),
          );

          if (await needsReview(access)) {
            return {
              kind: "proposal" as const,
              ...(await propose(tx, access)),
            };
          }

          const outcome = await service.update(id, values as never, {
            actor,
            expectedVersion: expectedVersion ?? 0,
            tx,
          });
          if (!outcome) throw deny("notFound");

          return {
            kind: "applied" as const,
            opened: await syncDraftSubmission(tx, {
              ...access,
              actor,
              moderation,
              row: outcome.row,
            }),
            outcome,
          };
        });

        if (result.kind === "proposal") {
          await announce(result.opened);

          return await toRecord(result.full, result.opened.row);
        }

        await contentEditorialWriteEffects(c, model, {
          outcomes: [result.outcome],
          pluginId,
        });
        await announce(result.opened);

        return await toRecord(result.outcome.row, await visibleSubmission(id));
      }

      const service = model.service(c);
      const result = await c.get("db").transaction(async tx => {
        const access = await authorize(tx, actor, await lockRow(tx, id));
        await assertPublicRelationTargets(tx, values);
        await assertRichTextFileOrigins(tx, values, {
          itemId: id,
          userId: actor.userId,
        });
        await assertWriteAccess(
          await contentAccessScopesForValues(c, accessModel, values),
        );

        if (await needsReview(access)) {
          return { kind: "proposal" as const, ...(await propose(tx, access)) };
        }

        const updated = await service.update(id, values as never, { tx });
        if (!updated) throw deny("notFound");

        return {
          kind: "applied" as const,
          opened: await syncDraftSubmission(tx, {
            ...access,
            actor,
            moderation,
            row: updated.row,
          }),
          updated,
        };
      });

      if (result.kind === "proposal") {
        await announce(result.opened);

        return await toRecord(result.full, result.opened.row);
      }

      await contentPlainWriteEffects(c, model, {
        changedFields: result.updated.changedFields,
        operation: "update",
        pluginId,
        row: result.updated.row,
      });
      await announce(result.opened);

      return await toRecord(result.updated.row, await visibleSubmission(id));
    },
  };
};
