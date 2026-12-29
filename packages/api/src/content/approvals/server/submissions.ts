import type { Context } from "hono";

import { and, desc, eq, sql } from "drizzle-orm";

import type { FilterReason } from "../../../lib/moderation/spam/const";
import type { ContentRecordContainer } from "../../containers/server/policy";
import type { ContentId } from "../../ids";
import type { AnyContentModel } from "../../server/model";
import type { ContentDatabase } from "../../server/service";
import type { AnyContentTypeDefinition } from "../../types";
import type {
  ContentSubmissionKind,
  ContentSubmissionRequirement,
} from "../const";
import type { ContentApprovalState } from "../schema";

import { core_content_submissions } from "../../../database/content-submissions";
import { contentApprovalSubmittedEvent } from "../../../events/content-approvals";
import { contentIdKey } from "../../ids";
import {
  recordContentApprovalResolved,
  recordContentApprovalSubmitted,
} from "../../server/notifications/intents";

export type { ContentApprovalState } from "../schema";

export type ContentSubmissionRow = typeof core_content_submissions.$inferSelect;

export const toContentApprovalState = (
  row: ContentSubmissionRow,
): ContentApprovalState => ({
  id: row.id,
  kind: row.kind,
  reason: row.status === "rejected" ? row.reason : null,
  status: row.status,
  submittedAt: row.createdAt,
  values: row.status === "pending" && row.kind === "edit" ? row.values : null,
});

/**
 * What a moderator reviews of a new record, as one opaque token: the submission
 * and the draft it describes. It changes with every edit of either, from the
 * site or the AdminCP. Times count in milliseconds, as the driver reads them.
 */
export const contentSubmissionRevision = (
  definition: AnyContentTypeDefinition | null,
  submission: Pick<ContentSubmissionRow, "updatedAt">,
  record: null | Record<string, unknown>,
): string => {
  const { updatedAt } = submission;
  const state = definition?.editorial.enabled
    ? record?.version
    : record?.updatedAt;
  const draft = state instanceof Date ? state.getTime() : state;

  return `${updatedAt.getTime()}-${typeof draft === "number" ? draft : ""}`;
};

export const findSubmissionModel = (
  c: Context,
  submission: Pick<ContentSubmissionRow, "contentTypeId" | "pluginId">,
): AnyContentModel | null =>
  (c.get("core")?.contentModels ?? []).find(
    entry =>
      entry.pluginId === submission.pluginId &&
      entry.model.definition.id === submission.contentTypeId,
  )?.model ?? null;

const itemCondition = (definition: AnyContentTypeDefinition, id: ContentId) =>
  and(
    eq(core_content_submissions.contentTypeId, definition.id),
    eq(core_content_submissions.itemId, contentIdKey(id)),
  );

export const findPendingContentSubmission = async (
  db: ContentDatabase,
  definition: AnyContentTypeDefinition,
  id: ContentId,
  { lock = false }: { lock?: boolean } = {},
): Promise<ContentSubmissionRow | null> => {
  const query = db
    .select()
    .from(core_content_submissions)
    .where(
      and(
        itemCondition(definition, id),
        eq(core_content_submissions.status, "pending"),
      ),
    )
    .limit(1);
  const [row] = lock ? await query.for("update") : await query;

  return row ?? null;
};

/** The newest submission of a record, whatever its status. */
export const findLatestContentSubmission = async (
  db: ContentDatabase,
  definition: AnyContentTypeDefinition,
  id: ContentId,
): Promise<ContentSubmissionRow | null> => {
  const [row] = await db
    .select()
    .from(core_content_submissions)
    .where(itemCondition(definition, id))
    .orderBy(
      desc(core_content_submissions.createdAt),
      desc(core_content_submissions.id),
    )
    .limit(1);

  return row ?? null;
};

export interface OpenContentSubmissionInput {
  /** `null` only for an older record whose author has no account. */
  authorId: null | number;
  baseUpdatedAt?: Date | null;
  baseValues?: null | Record<string, unknown>;
  baseVersion?: null | number;
  container: ContentRecordContainer | null;
  definition: AnyContentTypeDefinition;
  /** Why the content filters sent it here, shown to moderators as chips. */
  filterReasons?: FilterReason[] | null;
  itemId: ContentId;
  kind: ContentSubmissionKind;
  pluginId: string;
  /** A new record's requested publication time; approving books it. */
  requestedPublishAt?: Date | null;
  /** The zone the author picked `requestedPublishAt` in. */
  requestedTimeZone?: null | string;
  /** Set when the author may not approve it themselves. */
  requirement?: ContentSubmissionRequirement | null;
  values: Record<string, unknown>;
}

/**
 * Opens a pending submission. A record has at most one: an older pending one
 * is marked `superseded` in the same transaction, and its id is returned so
 * the caller can say what was replaced.
 *
 * The moderators' notification intent is stored in the same transaction, so
 * it commits - or rolls back - with the submission.
 */
export const openContentSubmission = async (
  c: Context,
  tx: ContentDatabase,
  input: OpenContentSubmissionInput,
): Promise<{ replaced: null | number; row: ContentSubmissionRow }> => {
  const previous = await findPendingContentSubmission(
    tx,
    input.definition,
    input.itemId,
    { lock: true },
  );
  if (previous) {
    await tx
      .update(core_content_submissions)
      .set({ decidedAt: new Date(), status: "superseded" })
      .where(eq(core_content_submissions.id, previous.id));
    await recordContentApprovalResolved(c, tx, previous);
  }

  const row = await insertContentSubmission(tx, input);
  await recordContentApprovalSubmitted(c, tx, row);

  return { replaced: previous?.id ?? null, row };
};

/**
 * Stores a pending submission and tells nobody. The caller has made sure that
 * the record has no other pending one.
 */
export const insertContentSubmission = async (
  tx: ContentDatabase,
  input: OpenContentSubmissionInput,
  /** When it was sent in, if that wasn't now. */
  submittedAt?: Date,
): Promise<ContentSubmissionRow> => {
  const [row] = await tx
    .insert(core_content_submissions)
    .values({
      ...(submittedAt ? { createdAt: submittedAt } : {}),
      authorId: input.authorId,
      baseUpdatedAt: input.baseUpdatedAt ?? null,
      baseValues: input.baseValues ?? null,
      baseVersion: input.baseVersion ?? null,
      containerDefinitionId: input.container?.definition.id ?? null,
      containerId: input.container?.container.id ?? null,
      contentTypeId: input.definition.id,
      filterReasons: input.filterReasons ?? null,
      itemId: contentIdKey(input.itemId),
      kind: input.kind,
      pluginId: input.pluginId,
      requestedPublishAt: input.requestedPublishAt ?? null,
      requestedTimeZone: input.requestedTimeZone ?? null,
      requirement: input.requirement ?? null,
      values: input.values,
    })
    .returning();

  return row;
};

/**
 * Keeps a pending create's snapshot in step with the draft it describes. With
 * `filter`, the content filters' reasons of the new text replace the old ones.
 * A `requirement` is added and never taken away here.
 */
export const refreshContentSubmissionValues = async (
  tx: ContentDatabase,
  id: number,
  values: Record<string, unknown>,
  {
    filter,
    requirement,
  }: {
    filter?: { filterReasons: FilterReason[] | null };
    requirement?: ContentSubmissionRequirement | null;
  } = {},
): Promise<void> => {
  // Merged, not replaced: review values a create contribution added (a forum
  // poll beside its topic) are not fields and stay as they are.
  await tx
    .update(core_content_submissions)
    .set({
      values: sql`${core_content_submissions.values} || ${sql.param(values)}::jsonb`,
      ...filter,
      ...(requirement ? { requirement } : {}),
    })
    .where(
      and(
        eq(core_content_submissions.id, id),
        eq(core_content_submissions.status, "pending"),
      ),
    );
};

/**
 * Sets plain-text review values on a new record's pending submission, beside
 * its fields - what a plugin's create contribution showed the moderator, after
 * the author changed it. `null` removes a key. Does nothing while no new record
 * waits: the values of a proposed edit are written to the record as they are.
 * Keys must not name fields of the content type. Server-only.
 */
export const setContentSubmissionReview = async (
  tx: ContentDatabase,
  definition: AnyContentTypeDefinition,
  itemId: ContentId,
  review: Readonly<Record<string, null | string>>,
): Promise<void> => {
  const keys = Object.keys(review);
  if (keys.length === 0) return;
  if (keys.some(key => key in definition.fields)) {
    throw new Error(
      `A submission review key names a field of "${definition.id}".`,
    );
  }

  const set = Object.fromEntries(
    Object.entries(review).filter(([, value]) => value !== null),
  );
  let next = sql`${core_content_submissions.values}`;
  for (const key of keys.filter(name => review[name] === null)) {
    next = sql`(${next} - ${key}::text)`;
  }
  await tx
    .update(core_content_submissions)
    .set({ values: sql`${next} || ${sql.param(set)}::jsonb` })
    .where(
      and(
        itemCondition(definition, itemId),
        eq(core_content_submissions.kind, "create"),
        eq(core_content_submissions.status, "pending"),
      ),
    );
};

/** Ends the pending submission of a record that no longer exists. */
export const cancelContentSubmissions = async (
  tx: ContentDatabase,
  definition: AnyContentTypeDefinition,
  id: ContentId,
): Promise<void> => {
  await tx
    .update(core_content_submissions)
    .set({ decidedAt: new Date(), status: "cancelled" })
    .where(
      and(
        itemCondition(definition, id),
        eq(core_content_submissions.status, "pending"),
      ),
    );
};

export const emitContentApprovalSubmitted = async (
  c: Context,
  { replaced, row }: { replaced: null | number; row: ContentSubmissionRow },
): Promise<void> => {
  await c.get("events").emit(contentApprovalSubmittedEvent, {
    authorId: row.authorId,
    containerId: row.containerId,
    contentId: row.itemId,
    contentTypeId: row.contentTypeId,
    kind: row.kind,
    pluginId: row.pluginId,
    replacedSubmissionId: replaced,
    submissionId: row.id,
  });
};
