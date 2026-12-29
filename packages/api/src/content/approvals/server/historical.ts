import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { eq } from "drizzle-orm";
import { z } from "zod";

import type { ContentHistoricalStateCode } from "../../errors";
import type { ContentId } from "../../ids";
import type { ContentDatabase } from "../../server/service";

import { lockContentAuthorStanding } from "../../../lib/moderation/sanctions/load";
import { CONTENT_HISTORICAL_STATE_CODES } from "../../const";
import { resolveContentRowContainer } from "../../containers/server/policy";
import { ContentHistoricalStateError } from "../../errors";
import { parseContentId } from "../../ids";
import { contentDefinitionOf, findContentModel } from "../../server/model";
import { contentPublicWriteValues } from "../../server/public-write-values";
import {
  findLatestContentSubmission,
  findPendingContentSubmission,
  insertContentSubmission,
} from "./submissions";

/** A draft that `createHistorical` wrote. */
export interface ContentHistoricalSubmissionTarget {
  /** The id of a registered content type, such as `forum.topic`. */
  contentTypeId: string;
  /** A number for `serial` ids, a string for `bigint` and `uuid`. */
  itemId: ContentId;
}

export interface ContentHistoricalSubmissionOptions {
  /**
   * When the author sent it in. It orders the approval queue and is what the
   * author and the moderators see. Not earlier than the record's `createdAt`.
   */
  submittedAt: Date;
}

/**
 * - `applied`: it waits in the approval queue now.
 * - `unchanged`: it was waiting already, with this date.
 * - `conflict`: nothing was written. `pending` means that another submission
 *   of the record waits, `decided` that one was decided or replaced before,
 *   `published` that the record is or was public, and `record_gone` that
 *   somebody deleted it.
 */
export type ContentHistoricalSubmissionResult =
  | {
      reason: "decided" | "pending" | "published" | "record_gone";
      status: "conflict";
      /** The submission in the way, if there is one. */
      submissionId: null | number;
    }
  | { status: "applied" | "unchanged"; submissionId: number };

/**
 * Puts a draft that was already waiting for approval elsewhere into the
 * approval queue, with its original date, in the caller's transaction. For
 * trusted server code such as an import, after `createHistorical` without a
 * `publishedAt`. The draft stays a draft, whatever the publishing rules of its
 * container say: those are for new posts.
 *
 * Nobody is told: no event, and no notification for moderators, now or later.
 * From here on it is an ordinary submission. A moderator with `can_approve`
 * where the record is filed finds it in the queue, the author can still edit
 * it, and a decision publishes the record and tells the author as always.
 *
 * While a sanction sends the author's posts to review, somebody else has to
 * approve this one too.
 *
 * Repeating a call is safe. It never reopens what a moderator decided.
 *
 * Only new records can wait like this. A proposed edit of a published record
 * can't be imported. Server-only.
 *
 * @throws {ContentHistoricalStateError} When the content type can't have
 * submissions (`unsupported`) or `submittedAt` can't be right. Nothing was
 * written, and the transaction stays usable.
 *
 * @example
 * ```ts
 * const { row } = await topics.createHistorical(values, {
 *   actor: CONTENT_SYSTEM_ACTOR,
 *   state: { createdAt: writtenAt },
 *   tx,
 * });
 * const result = await submitContentHistoricalDraft(
 *   c,
 *   tx,
 *   { contentTypeId: "forum.topic", itemId: row.id },
 *   { submittedAt: writtenAt },
 * );
 * if (result.status === "conflict") report(result.reason);
 * ```
 */
export const submitContentHistoricalDraft = async (
  c: Context,
  tx: ContentDatabase,
  { contentTypeId, itemId }: ContentHistoricalSubmissionTarget,
  { submittedAt }: ContentHistoricalSubmissionOptions,
): Promise<ContentHistoricalSubmissionResult> => {
  const refuse = (
    code: ContentHistoricalStateCode,
    field: null | string,
    message: string,
  ): never => {
    throw new ContentHistoricalStateError(message, {
      code,
      contentTypeId,
      field,
    });
  };
  const codes = CONTENT_HISTORICAL_STATE_CODES;

  const registered = findContentModel(
    c.get("core")?.contentModels ?? [],
    contentTypeId,
  );
  if (!registered) {
    return refuse(
      codes.unsupported,
      null,
      "No installed plugin registers this content type.",
    );
  }
  const { model, pluginId } = registered;
  const definition = contentDefinitionOf(model);
  const { ownerField } = definition.publicWrite;
  if (
    !definition.publicWrite.enabled ||
    ownerField === null ||
    !definition.publication.enabled ||
    definition.localization.enabled
  ) {
    return refuse(
      codes.unsupported,
      null,
      "Only a content type with `publicWrite` and `publication`, and without `localization`, has submissions of new records.",
    );
  }
  const id = parseContentId(definition.idStrategy, itemId);
  if (id === null) {
    return refuse(
      codes.stateInvalid,
      "itemId",
      `Expected a ${definition.idStrategy} record identifier.`,
    );
  }
  if (!z.date().safeParse(submittedAt).success) {
    return refuse(
      codes.stateInvalid,
      "submittedAt",
      '"submittedAt" is not a valid date.',
    );
  }
  if (submittedAt > new Date()) {
    return refuse(
      codes.dateInFuture,
      "submittedAt",
      '"submittedAt" is in the future.',
    );
  }

  const table: PgTable = model.table;
  const column = (model.columns as Record<string, PgColumn>).id;
  const record = () => tx.select().from(table).where(eq(column, id)).limit(1);
  const authorOf = (row: Record<string, unknown>): null | number => {
    const author = row[ownerField];

    return typeof author === "number" ? author : null;
  };
  const standingOf = async (author: null | number) =>
    author === null ? "allowed" : await lockContentAuthorStanding(tx, author);
  const gone = {
    reason: "record_gone",
    status: "conflict",
    submissionId: null,
  } as const;

  // The member before the record, like every content write.
  const [found] = (await record()) as Record<string, unknown>[];
  if (!found) return gone;
  let standing = await standingOf(authorOf(found));
  const [row] = (await record().for("update")) as Record<string, unknown>[];
  if (!row || row.deletedAt != null) return gone;
  if (authorOf(row) !== authorOf(found)) {
    standing = await standingOf(authorOf(row));
  }

  // Read under the record's lock, so two imports can't both find nothing.
  const existing =
    (await findPendingContentSubmission(tx, definition, id)) ??
    (await findLatestContentSubmission(tx, definition, id));
  if (existing) {
    if (existing.status !== "pending") {
      return {
        reason: "decided",
        status: "conflict",
        submissionId: existing.id,
      };
    }

    return existing.kind === "create" &&
      existing.createdAt.getTime() === submittedAt.getTime()
      ? { status: "unchanged", submissionId: existing.id }
      : {
          reason: "pending",
          status: "conflict",
          submissionId: existing.id,
        };
  }
  if (row.status === "published" || row.publishedAt !== null) {
    return { reason: "published", status: "conflict", submissionId: null };
  }
  if (submittedAt < (row.createdAt as Date)) {
    return refuse(
      codes.stateConflict,
      "submittedAt",
      '"submittedAt" is earlier than the record\'s "createdAt".',
    );
  }

  const submission = await insertContentSubmission(
    tx,
    {
      authorId: authorOf(row),
      container: await resolveContentRowContainer(c, tx, definition, row),
      definition,
      itemId: id,
      kind: "create",
      pluginId,
      requirement: standing === "approval" ? "author_sanction" : null,
      values: await contentPublicWriteValues(c, model, row, tx),
    },
    submittedAt,
  );

  return { status: "applied", submissionId: submission.id };
};
