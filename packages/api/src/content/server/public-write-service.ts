import type {
  PgColumn,
  PgTableWithColumns,
  TableConfig,
} from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, getColumns, getColumnTable, inArray } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";

import type { ContentAuthorStanding } from "../../lib/moderation/sanctions/policy";
import type { FilterReason } from "../../lib/moderation/spam/const";
import type { ContentAccessAction } from "../access/policy";
import type { ContentAccessScopeRef } from "../access/server/source";
import type { ContentSubmissionRequirement } from "../approvals/const";
import type { ContentSubmissionRow } from "../approvals/server/submissions";
import type { EffectiveContentContainerPolicy } from "../containers/policies";
import type { ContentRecordContainer } from "../containers/server/policy";
import type { ContentId, ContentIdOf } from "../ids";
import type { ContentMemberScheduleRequest } from "../member-schedules";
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

import { core_content_schedules } from "../../database/content";
import { core_files } from "../../database/files";
import { resolveEditorUploadPolicy } from "../../lib/editor-upload-policy";
import { formatBytes } from "../../lib/format-bytes";
import {
  contentAuthorStanding,
  lockContentAuthorStanding,
} from "../../lib/moderation/sanctions/load";
import { resolveContentAccessActor } from "../access/server/actor";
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
import { CONTENT_MEMBER_SCHEDULE_CODES } from "../member-schedules";
import { isContentReferenceCollection } from "../paths";
import {
  loadAuthorContentTags,
  readContentTags,
} from "../tags/server/associations";
import { assertContentTagChoices } from "../tags/server/author";
import { CONTENT_TAGS_KEY, contentTagIdsOf } from "../tags/server/store";
import {
  autoFollowContentThreadRoot,
  emitContentAutoFollow,
} from "./auto-follow";
import { contentThreadRootsClosedTo } from "./content-actions-access";
import { emitContentEvent } from "./emit";
import { ContentFilteredError, runContentFilters } from "./filters";
import { canViewHiddenContentRecord } from "./hidden-access";
import {
  bookContentMemberSchedule,
  cancelContentMemberScheduleRow,
  ContentMemberScheduleError,
  findContentMemberScheduleRow,
  loadContentMemberScheduleStates,
  prepareContentMemberSchedule,
} from "./member-schedules";
import {
  authorizeContentPublicWrite,
  contentPublicWriteOwnerOf,
  contentPublicWriteRefusal,
  resolveContentPublicWriteActor,
} from "./public-write-authorization";
import {
  contentPublicWriteFields,
  contentPublicWriteValues,
} from "./public-write-values";
import { publicationMethods } from "./publication";
import { ContentThreadPlacementError } from "./thread";
import { isContentBaseRowPublic } from "./visibility";
import {
  contentEditorialWriteEffects,
  contentPlainWriteEffects,
} from "./write-effects";

/**
 * A plugin's own rows written together with a public create, in the record's
 * transaction - a forum poll attached to a new topic. Pass it to
 * `ContentPublicWriteService.create` from a plugin route; the generated
 * create route never takes one, so content types without it keep their
 * schemas and fast path. Server-only.
 *
 * @example
 * ```ts
 * await createContentPublicWriteService({ c, model, pluginId }).create(values, {
 *   contribution: {
 *     texts: { "poll.question": poll.question },
 *     write: async (tx, { itemId, texts }) => {
 *       await tx.insert(my_polls).values({ itemId, question: texts["poll.question"] });
 *
 *       return { review: { poll: texts["poll.question"] } };
 *     },
 *   },
 * });
 * ```
 */
export interface ContentPublicCreateContribution {
  /**
   * Plain text the contribution stores, keyed by the name a filter issue
   * reports for it (for example `poll.question`). It goes through the word
   * filter and the new-member link rules with the record's own fields: a
   * rejected word refuses the whole create with `422`, and a word or link
   * that needs review holds the whole create for a moderator. `write` gets
   * the filtered text. A key must not name a field of the content type.
   */
  texts?: Readonly<Record<string, string>>;
  /**
   * Runs inside the create's transaction once the record row exists, after
   * every authorization, access and container check and before the record
   * is published or submitted for review. Throwing rolls the record back
   * too. Return `review` to show the moderator who reviews the create
   * plain-text values beside the record's fields, keyed like a field (the
   * key must not name one); they are labelled from the plugin's
   * `content.<type>.fields.<key>` message.
   */
  write: (
    tx: ContentDatabase,
    input: {
      /** How the record is published: live now, or a draft waiting for review. */
      decision: ContentPublicationDecision;
      itemId: ContentId;
      row: Record<string, unknown>;
      /** `texts` after the word filter's replacements. */
      texts: Record<string, string>;
    },
  ) => Promise<undefined | { review?: Record<string, string> }>;
}

export interface ContentPublicCreateOptions {
  /** Rows a plugin writes in the same transaction. See {@link ContentPublicCreateContribution}. */
  contribution?: ContentPublicCreateContribution;
  schedule?: ContentMemberScheduleRequest;
}

export interface ContentPublicWriteService<TDefinition> {
  /**
   * With `schedule` (a content type with `publicWrite.create.scheduling`),
   * the record is saved as a private draft and booked - or sent for review
   * with the requested time - instead of being published now.
   */
  create: (
    values: ContentPublicCreateInput<TDefinition>,
    options?: ContentPublicCreateOptions,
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
  const memberScheduling = editorial && publicWrite.create.scheduling.enabled;

  const readable = contentPublicWriteFields(definition);
  // Tags travel with the values like a collection, submissions included.
  const tagged = definition.tags.enabled;

  const deny = (
    reason: ContentPublicWriteDenied["reason"],
    issue: ContentPublicWriteDenied["issue"] = null,
  ) => new ContentPublicWriteDenied({ contentTypeId, issue, reason });

  /**
   * The filter stage: word filter and new-member link rules, before the
   * transaction. A refusal throws; `moderation` says the write goes to the
   * approval queue, and why.
   */
  const filterWrite = async (
    values: Record<string, unknown>,
    texts: Readonly<Record<string, string>> = {},
  ): Promise<{
    moderation: null | { filterReasons: FilterReason[] };
    texts: Record<string, string>;
    values: Record<string, unknown>;
  }> => {
    const extraTextFields = Object.keys(texts);
    const outcome = await runContentFilters(c, {
      definition,
      extraTextFields,
      values: { ...values, ...texts },
    });
    if (outcome.action === "reject") {
      throw new ContentFilteredError({ contentTypeId, issues: outcome.issues });
    }

    const filtered: Record<string, unknown> = { ...outcome.values };
    const filteredTexts: Record<string, string> = {};
    for (const key of extraTextFields) {
      const text = filtered[key];
      filteredTexts[key] = typeof text === "string" ? text : "";
      delete filtered[key];
    }

    return {
      moderation:
        outcome.action === "moderate"
          ? { filterReasons: outcome.reasons }
          : null,
      texts: filteredTexts,
      values: filtered,
    };
  };

  /** A contribution's keys must stay out of the record's own fields. */
  const assertContributionKeys = (keys: readonly string[], label: string) => {
    const taken = keys.find(key => key in definition.fields);
    if (taken === undefined) return;

    throw new ContentEngineError(
      `A public create contribution's ${label} "${taken}" names a field of the content type. Use a key of its own, such as "poll.${taken}".`,
      { contentTypeId },
    );
  };

  const accessModel = model as unknown as AnyContentModel;
  // A reply is written - and edited - under its parent's `comment` rule. A
  // top-level record needs its scopes' `create` rule to start and only their
  // `read` rule to edit, so closing a forum to new topics leaves old ones alone.
  const writeAction = (operation: "create" | "update"): ContentAccessAction => {
    if (contentAccessSourceOf(c, accessModel)?.kind === "parent") {
      return "comment";
    }

    return operation === "create" ? "create" : "read";
  };

  /**
   * The access rules of the scopes a write lands in, decided from the
   * database for this request - so a role taken away a moment ago is already
   * gone, whatever form the member still has open. A scope they may not even
   * see is a 404, like a record that does not exist. A session whose user is
   * gone is signed out: what guests are granted never authorizes a write.
   */
  const assertWriteAccess = async (
    operation: "create" | "update",
    scopes: ContentAccessScopeRef[] | null | undefined,
  ): Promise<void> => {
    if (!scopes) throw deny("notFound");
    if (scopes.length === 0) return;

    const actor = await resolveContentAccessActor(c);
    if (actor.kind === "guest") throw deny("unauthenticated");

    const decision = await decideContentAccessForScopes(c, {
      action: writeAction(operation),
      actor,
      scopes,
    });
    if (decision.allowed) return;

    const visible = await decideContentAccessForScopes(c, {
      action: "view",
      actor,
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

  /**
   * What the member's sanctions leave of a write to their own content. `approval`
   * sends it to another person - through a record that can wait as a draft - and
   * outranks whatever they may moderate.
   */
  const assertMayWrite = (standing: ContentAuthorStanding): void => {
    if (standing === "refused") {
      throw deny(
        "forbidden",
        CONTENT_PUBLIC_WRITE_ISSUE_CODES.postingRestricted,
      );
    }
    if (standing === "approval" && !definition.publication.enabled) {
      throw deny(
        "forbidden",
        CONTENT_PUBLIC_WRITE_ISSUE_CODES.approvalRequired,
      );
    }
  };

  const requirementOf = (
    standing: ContentAuthorStanding,
  ): ContentSubmissionRequirement | null =>
    standing === "approval" ? "author_sanction" : null;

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

    const collection = isContentReferenceCollection(definition.fields[field]);
    const source = collection ? model.advancedTables.junctions[field] : table;
    const name = collection ? "relatedItemId" : columns[field]?.name;
    let resolved: null | PgColumn = null;
    for (const foreignKey of getTableConfig(source as never).foreignKeys) {
      const reference = foreignKey.reference();
      if (reference.columns.some(column => column.name === name)) {
        resolved = reference.foreignColumns[0] ?? null;
        break;
      }
    }
    relationTargets.set(field, resolved);

    return resolved;
  };

  /**
   * The tags a write adds must be ones the author may add: a restricted tag
   * needs one of its roles, another member's waiting suggestion needs
   * "Suggest new tags". Tags the record already carries always stay.
   */
  const assertTagChoices = async (
    tx: ContentDatabase,
    values: Record<string, unknown>,
    itemId: ContentId | null,
  ): Promise<void> => {
    if (!tagged || !Array.isArray(values[CONTENT_TAGS_KEY])) return;
    const ids = contentTagIdsOf(values[CONTENT_TAGS_KEY]);
    const key = itemId === null ? null : contentIdKey(itemId);
    const current =
      key === null
        ? []
        : (
            (
              await readContentTags(tx, contentTypeId, [key], {
                includePending: true,
              })
            ).get(key) ?? []
          ).map(tag => tag.id);
    await assertContentTagChoices(c, tx, { contentTypeId, current, ids });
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
    // Check each file once, preserving the first offending field for errors.
    const origins = new Map<number, string>();
    for (const [field, value] of Object.entries(values)) {
      if (definition.fields[field]?.kind !== "richText") continue;
      for (const id of richTextFileIdsOf(value)) {
        if (!origins.has(id)) origins.set(id, field);
      }
    }
    if (!origins.size) return;

    const ids = [...origins.keys()];
    for (let start = 0; start < ids.length; start += 1000) {
      const owned = await tx
        .select({ id: core_files.id })
        .from(core_files)
        .where(
          and(
            inArray(core_files.id, ids.slice(start, start + 1000)),
            eq(core_files.userId, userId),
          ),
        );
      for (const { id } of owned) origins.delete(id);
    }
    for (const [fileId, field] of origins) {
      if (
        itemId !== undefined &&
        (await contentRecordHasFile(c, accessModel, itemId, fileId))
      )
        continue;
      throw new ContentPublicWriteInputError({
        contentTypeId,
        field,
        message: "The document references a file that is not available.",
      });
    }
  };

  /**
   * Refuses a write that adds files when the member's files in the record's
   * documents are larger together than their roles let one post hold. A write
   * that adds none always passes, so a lower limit never locks an older post.
   */
  const assertSubmissionSize = async (
    tx: ContentDatabase,
    values: Record<string, unknown>,
    { itemId, userId }: { itemId?: ContentId; userId: number },
  ): Promise<void> => {
    const fileFieldsOf = (record: object): Map<number, string> =>
      new Map(
        Object.entries(record)
          .filter(([field]) => definition.fields[field]?.kind === "richText")
          .flatMap(([field, value]) =>
            [...richTextFileIdsOf(value)].map(id => [id, field] as const),
          ),
      );
    const named = fileFieldsOf(values);
    if (named.size === 0) return;

    const { kinds, maxSubmissionBytes } = await resolveEditorUploadPolicy(c);
    // Without uploads there is nothing new to weigh: files stored before stay
    // the member's to use.
    if (maxSubmissionBytes === null || kinds.size === 0) return;

    const [stored = {}] =
      itemId === undefined
        ? []
        : await tx.select().from(table).where(eq(columns.id, itemId)).limit(1);
    const held = fileFieldsOf(stored);
    const added = [...named].find(([id]) => !held.has(id));
    if (!added) return;

    const ids = [...fileFieldsOf({ ...stored, ...values }).keys()];
    let total = 0;
    for (let start = 0; start < ids.length; start += 1000) {
      const owned = await tx
        .select({ size: core_files.size })
        .from(core_files)
        .where(
          and(
            inArray(core_files.id, ids.slice(start, start + 1000)),
            eq(core_files.userId, userId),
          ),
        );
      total += owned.reduce((sum, { size }) => sum + size, 0);
    }
    if (total <= maxSubmissionBytes) return;

    throw new ContentPublicWriteInputError({
      code: CONTENT_PUBLIC_WRITE_ISSUE_CODES.filesTooLarge,
      contentTypeId,
      field: added[1],
      message: formatBytes(maxSubmissionBytes),
    });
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
    tx?: ContentDatabase,
  ): Promise<Record<string, unknown>> =>
    await contentPublicWriteValues(c, accessModel, row, tx);

  const toRecord = async (
    row: Record<string, unknown>,
    approval: ContentSubmissionRow | null = null,
  ): Promise<ContentPublicWriteRecord<TDefinition>> => {
    const id = requireContentId(definition.idStrategy, row.id, contentTypeId);
    const slugField = definition.publicApi.slugField;
    const slug = slugField ? row[slugField] : null;
    const values = await valuesOf(row);
    const approvalState = approval ? toContentApprovalState(approval) : null;
    // The form shows tags as summaries, in order, suggestions waiting for staff
    // marked `pending`. Submissions keep the bare ids (see `valuesOf`).
    if (tagged) {
      const idsIn = (source: null | Record<string, unknown> | undefined) =>
        Array.isArray(source?.[CONTENT_TAGS_KEY])
          ? contentTagIdsOf(source[CONTENT_TAGS_KEY])
          : null;
      const current = idsIn(values) ?? [];
      const proposed = idsIn(approvalState?.values);
      const known = await loadAuthorContentTags(c.get("db"), [
        ...current,
        ...(proposed ?? []),
      ]);
      const summaries = (ids: number[]) =>
        ids.flatMap(tagId => known.get(tagId) ?? []);
      values[CONTENT_TAGS_KEY] = summaries(current);
      if (approvalState?.values && proposed) {
        approvalState.values = {
          ...approvalState.values,
          [CONTENT_TAGS_KEY]: summaries(proposed),
        };
      }
    }

    const schedule =
      memberScheduling && row.status !== "published"
        ? ((
            await loadContentMemberScheduleStates(c.get("db"), definition, [id])
          ).get(contentIdKey(id)) ?? null)
        : null;

    return {
      approval: approvalState,
      id,
      publishedAt: (row.publishedAt as Date | null | undefined) ?? null,
      schedule,
      slug: typeof slug === "string" ? slug : null,
      status: row.status as ContentPublicationStatus,
      values,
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
      "update",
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
      const refusal = contentPublicWriteRefusal(row);
      throw deny(
        refusal,
        decision.reason === "editWindowClosed" && refusal === "forbidden"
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
      requirement,
      requested = null,
      row,
      via,
    }: {
      actor: ContentPublicWriteActor;
      container: ContentRecordContainer | null;
      moderation: Awaited<ReturnType<typeof filterWrite>>["moderation"];
      policy: EffectiveContentContainerPolicy | null;
      /** The draft's booked publish request, carried into a fresh review. */
      requested?: null | { publishAt: Date; timeZone: null | string };
      requirement: ContentSubmissionRequirement | null;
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
        await valuesOf(row, tx),
        {
          filter:
            via === "owner"
              ? { filterReasons: moderation?.filterReasons ?? null }
              : undefined,
          requirement,
        },
      );

      return null;
    }
    const flagged = requested !== null && moderation !== null;
    const resubmits =
      via === "owner" &&
      (flagged ||
        (policy?.policy.publish === "approve" &&
          !(await canApprove(container))));
    if (!resubmits) {
      if (requirement === null) return null;
      // Without a container that reviews, only a create that was turned down
      // goes back to the queue. A private draft stays one.
      const latest = await findLatestContentSubmission(tx, definition, id);
      if (latest?.status !== "rejected" || latest.kind !== "create") {
        return null;
      }
    }

    return await openContentSubmission(c, tx, {
      authorId: actor.userId,
      container,
      definition,
      itemId: id,
      kind: "create",
      pluginId,
      requirement,
      values: await valuesOf(row, tx),
      ...moderation,
      ...(requested
        ? {
            requestedPublishAt: requested.publishAt,
            requestedTimeZone: requested.timeZone,
          }
        : {}),
    });
  };

  const announce = async (
    opened: null | { replaced: null | number; row: ContentSubmissionRow },
  ): Promise<void> => {
    if (opened) await emitContentApprovalSubmitted(c, opened);
  };

  return {
    create: async (values, options) => {
      const contribution = options?.contribution;
      if (!publicWrite.create.enabled || ownerField === null) {
        throw deny("notFound");
      }
      const actor = requireActor();
      if (options?.schedule && !memberScheduling) {
        throw new ContentMemberScheduleError(
          CONTENT_MEMBER_SCHEDULE_CODES.notAllowed,
          "This content type cannot be scheduled by members.",
        );
      }
      if (contribution?.texts) {
        assertContributionKeys(Object.keys(contribution.texts), "text");
      }
      // Before the filters, which count and announce what they match.
      assertMayWrite(await contentAuthorStanding(c, actor.userId));
      const {
        moderation,
        texts,
        values: parsed,
      } = await filterWrite(schemas.create.parse(values), contribution?.texts);
      // Decided before anything is written: the same membership, field, file
      // and filter checks as posting now run below, unchanged.
      const scheduling = options?.schedule
        ? await prepareContentMemberSchedule(c, {
            definition,
            request: options.schedule,
            userId: actor.userId,
          })
        : null;
      const stamped = { ...parsed, [ownerField]: actor.userId };

      /** The contribution's rows, beside the new record in the same transaction. */
      const contribute = async (
        tx: ContentDatabase,
        row: Record<string, unknown>,
        decision: ContentPublicationDecision,
      ): Promise<Record<string, string>> => {
        if (!contribution) return {};
        const result = await contribution.write(tx, {
          decision,
          itemId: requireContentId(
            definition.idStrategy,
            row.id,
            contentTypeId,
          ),
          row,
          texts,
        });
        const review = result?.review ?? {};
        assertContributionKeys(Object.keys(review), "review key");

        return review;
      };

      const prepare = async (tx: ContentDatabase) => {
        const standing = await lockContentAuthorStanding(tx, actor.userId);
        assertMayWrite(standing);
        await assertPublicRelationTargets(tx, parsed);
        await assertTagChoices(tx, parsed, null);
        await assertRichTextFileOrigins(tx, parsed, { userId: actor.userId });
        await assertSubmissionSize(tx, parsed, { userId: actor.userId });
        await assertWriteAccess(
          "create",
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
        // A write the filters flagged, or whose author needs approval, waits
        // for a moderator instead of going live - in the approval queue even
        // where its container asks for none. One submission, whatever sent it.
        const decision: ContentPublicationDecision =
          (moderation ?? standing === "approval") &&
          resolved.status === "published"
            ? { ...resolved, approval: true, status: "draft" }
            : resolved;

        return { container, decision, requirement: requirementOf(standing) };
      };

      const submit = async (
        tx: ContentDatabase,
        row: Record<string, unknown>,
        {
          container,
          requirement,
        }: Pick<
          Awaited<ReturnType<typeof prepare>>,
          "container" | "requirement"
        >,
        review: Record<string, string>,
      ) =>
        await openContentSubmission(c, tx, {
          authorId: actor.userId,
          container,
          definition,
          itemId: row.id as ContentId,
          kind: "create",
          pluginId,
          requirement,
          values: { ...(await valuesOf(row, tx)), ...review },
          ...moderation,
          // Waiting for review with a requested time: nothing runs until a
          // moderator approves, and approving books it rather than publishing.
          ...(scheduling
            ? {
                requestedPublishAt: scheduling.publishAt,
                requestedTimeZone: scheduling.timeZone,
              }
            : {}),
        });

      if (editorial) {
        const service = editorialService();
        const { autoFollow, booked, created, opened, published } = await c
          .get("db")
          .transaction(async tx => {
            const prepared = await prepare(tx);
            const { decision } = prepared;
            // A type whose public creates stay drafts has nothing to publish
            // later either: scheduling never publishes what posting would not.
            if (
              scheduling &&
              !decision.approval &&
              decision.status !== "published"
            ) {
              throw new ContentMemberScheduleError(
                CONTENT_MEMBER_SCHEDULE_CODES.notAllowed,
                "Records you create here stay drafts, so there is nothing to schedule.",
              );
            }
            const created = await asInputError(
              async () =>
                await service.create(stamped as never, {
                  actor,
                  tx,
                }),
            );
            const review = await contribute(tx, created.row, decision);
            const published =
              decision.status === "published" && !scheduling
                ? await service.publish(created.row.id as never, { actor, tx })
                : null;
            const opened = decision.approval
              ? await submit(tx, created.row, prepared, review)
              : null;
            // Direct publication rights: the draft is booked against the
            // existing scheduler, at the version just written.
            const booked =
              scheduling && !decision.approval
                ? await bookContentMemberSchedule(c, tx, {
                    containerId: prepared.container?.container.id ?? null,
                    definition,
                    itemId: created.row.id,
                    itemVersion: created.version,
                    ownerId: actor.userId,
                    pluginId,
                    publishAt: scheduling.publishAt,
                    timeZone: scheduling.timeZone,
                  })
                : null;
            const autoFollow =
              published || opened
                ? await autoFollowContentThreadRoot(c, tx, {
                    definition,
                    row: created.row,
                    userId: actor.userId,
                  })
                : null;

            return { autoFollow, booked, created, opened, published };
          });

        await contentEditorialWriteEffects(c, model, {
          outcomes: [created, published],
          pluginId,
        });
        await announce(opened);
        await emitContentAutoFollow(c, autoFollow);
        if (booked) {
          await emitContentEvent(
            c,
            definition,
            "scheduled",
            {
              action: "publish",
              actorUserId: actor.userId,
              contentId: created.row.id,
              origin: "member",
              scheduledFor: booked.scheduledFor,
              scheduleId: booked.id,
            } as never,
            { pluginId },
          );
        }

        return await toRecord(published?.row ?? created.row, opened?.row);
      }

      const service = model.service(c);
      const { autoFollow, opened, row, status } = await c
        .get("db")
        .transaction(async tx => {
          const prepared = await prepare(tx);
          const { decision } = prepared;
          const created = await asInputError(
            async () => await service.create(stamped as never, { tx }),
          );
          const review = await contribute(tx, created, decision);
          // A plain draft does not count as replying.
          const follow = async () =>
            await autoFollowContentThreadRoot(c, tx, {
              definition,
              row: created,
              userId: actor.userId,
            });
          if (decision.status !== "published") {
            const opened = decision.approval
              ? await submit(tx, created, prepared, review)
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

      // Authorize and project the same snapshot. Keep the deletion and ownership
      // columns even when they are not part of the writable fields.
      const selection = lockSelection();
      for (const name of [...readable, definition.publicApi.slugField]) {
        if (columns[name]) selection[name] = columns[name];
      }
      const db = c.get("db");
      const [current] = await db
        .select(selection)
        .from(table)
        .where(eq(columns.id, id))
        .limit(1);
      const { row } = await authorize(db, actor, current ?? null);
      if (contentPublicWriteOwnerOf(definition, row) === actor.userId) {
        assertMayWrite(await contentAuthorStanding(c, actor.userId));
      }

      return await toRecord(row, await visibleSubmission(id));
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
      // Refused before the filters count and announce what they match.
      if (
        (await contentAuthorStanding(c, actor.userId)) === "refused" &&
        ownerField !== null
      ) {
        const [target] = await c
          .get("db")
          .select({ [ownerField]: columns[ownerField] })
          .from(table)
          .where(eq(columns.id, id))
          .limit(1);
        if (
          target &&
          contentPublicWriteOwnerOf(definition, target) === actor.userId
        ) {
          assertMayWrite("refused");
        }
      }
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
          requirement,
          row,
        }: {
          container: ContentRecordContainer | null;
          requirement: ContentSubmissionRequirement | null;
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

        const full = await model.service(c).findById(id, { tx });
        if (!full) throw deny("notFound");
        const base = await valuesOf(full, tx);
        const proposed = Object.fromEntries(
          [
            ...publicWrite.update.fields,
            ...(tagged ? [CONTENT_TAGS_KEY] : []),
          ].map(name => [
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
          requirement,
          values: proposed,
          ...moderation,
        });

        return { full, opened };
      };

      const needsReview = async ({
        container,
        policy,
        requirement,
        row,
        via,
      }: Awaited<ReturnType<typeof authorize>> & {
        requirement: ContentSubmissionRequirement | null;
      }) =>
        row.status === "published" &&
        // The author's sanction counts whatever else they may do here.
        (requirement !== null ||
          (via === "owner" &&
            // An edit the filters flagged is a proposal wherever it is filed.
            (moderation !== null ||
              (policy?.policy.edits === "approve" &&
                !(await canApprove(container))))));

      const workflow = editorial ? editorialService() : null;
      const result = await c.get("db").transaction(async tx => {
        const standing = await lockContentAuthorStanding(tx, actor.userId);
        const authorized = await authorize(tx, actor, await lockRow(tx, id));
        // A sanction is about the member's own content, not what they moderate.
        const own =
          contentPublicWriteOwnerOf(definition, authorized.row) ===
          actor.userId;
        if (own) assertMayWrite(standing);
        const access = {
          ...authorized,
          requirement: own ? requirementOf(standing) : null,
        };
        // A draft's booked publish request is locked with it: whatever this
        // edit decides about review, the old plan must not run alongside it.
        const intent =
          memberScheduling && access.row.status !== "published"
            ? await findContentMemberScheduleRow(tx, definition, id, {
                lock: true,
              })
            : null;
        const activeIntent =
          intent?.status === "pending" || intent?.status === "held"
            ? intent
            : null;
        await assertPublicRelationTargets(tx, values);
        await assertTagChoices(tx, values, id);
        await assertRichTextFileOrigins(tx, values, {
          itemId: id,
          userId: actor.userId,
        });
        await assertSubmissionSize(tx, values, {
          itemId: id,
          userId: actor.userId,
        });
        await assertWriteAccess(
          "update",
          await contentAccessScopesForValues(c, accessModel, values),
        );

        if (await needsReview(access)) {
          return { kind: "proposal" as const, ...(await propose(tx, access)) };
        }

        const outcome = await workflow?.update(id, values as never, {
          actor,
          expectedVersion: expectedVersion ?? 0,
          tx,
        });
        const updated = workflow
          ? outcome
          : await model.service(c).update(id, values as never, { tx });
        if (!updated) throw deny("notFound");

        const opened = await syncDraftSubmission(tx, {
          ...access,
          actor,
          moderation,
          requested: activeIntent
            ? {
                publishAt: activeIntent.scheduledFor,
                timeZone: activeIntent.timeZone,
              }
            : null,
          row: updated.row,
        });
        // A fresh review takes the requested time with it and the booked run
        // becomes inert in this transaction; an edit that needs none moves the
        // booking to the version just saved.
        const version = (updated.row as Record<string, unknown>).version;
        let cancelledIntent: Awaited<
          ReturnType<typeof cancelContentMemberScheduleRow>
        > = null;
        if (activeIntent && opened) {
          cancelledIntent = await cancelContentMemberScheduleRow(c, tx, {
            definition,
            itemId: id,
            pluginId,
          });
        } else if (activeIntent && typeof version === "number") {
          await tx
            .update(core_content_schedules)
            .set({ itemVersion: version })
            .where(eq(core_content_schedules.id, activeIntent.id));
        }

        return {
          cancelledIntent,
          kind: "applied" as const,
          outcome,
          opened,
          updated,
        };
      });

      if (result.kind === "proposal") {
        await announce(result.opened);

        return await toRecord(result.full, result.opened.row);
      }

      if (result.outcome) {
        await contentEditorialWriteEffects(c, model, {
          outcomes: [result.outcome],
          pluginId,
        });
      } else {
        await contentPlainWriteEffects(c, model, {
          changedFields: result.updated.changedFields,
          operation: "update",
          pluginId,
          row: result.updated.row,
        });
      }
      await announce(result.opened);
      if (result.cancelledIntent) {
        await emitContentEvent(
          c,
          definition,
          "schedule_cancelled",
          {
            action: "publish",
            actorUserId: actor.userId,
            contentId: id,
            origin: "member",
            scheduleId: result.cancelledIntent.id,
          } as never,
          { pluginId },
        );
      }

      return await toRecord(result.updated.row, await visibleSubmission(id));
    },
  };
};
