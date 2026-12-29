import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { eq } from "drizzle-orm";

import type { ContentScheduleRow } from "../../../database/content";
import type { ContentId } from "../../ids";
import type { ContentActor } from "../../revisions";
import type { ContentEditorialOutcome } from "../../server/editorial-service";
import type { AnyContentModel } from "../../server/model";
import type { ContentDatabase } from "../../server/service";
import type { AnyContentTypeDefinition } from "../../types";
import type { ContentSubmissionDecisionCode } from "../const";
import type { ContentSubmissionRow } from "./submissions";

import { core_content_submissions } from "../../../database/content-submissions";
import {
  contentApprovalApprovedEvent,
  contentApprovalRejectedEvent,
} from "../../../events/content-approvals";
import { withAuditContext } from "../../../lib/audit/context";
import { writeAuditLog } from "../../../lib/audit/write";
import { lockContentAuthorStanding } from "../../../lib/moderation/sanctions/load";
import { CONTENT_PERMISSIONS } from "../../const";
import { contentContainerSourceOf } from "../../containers/association";
import {
  canModerateContent,
  resolveContentRowContainer,
} from "../../containers/server/policy";
import { ContentInputError, ContentVersionConflict } from "../../errors";
import { parseContentId } from "../../ids";
import { contentAuditLabel } from "../../server/audit";
import { emitContentEvent } from "../../server/emit";
import {
  bookContentMemberSchedule,
  type ContentMemberScheduleHeld,
  emitContentMemberScheduleHeld,
  holdContentMemberSchedule,
} from "../../server/member-schedules";
import { contentDefinitionOf } from "../../server/model";
import {
  recordContentApprovalResolved,
  recordContentModerationDecision,
} from "../../server/notifications/intents";
import { publicationMethods } from "../../server/publication";
import {
  contentEditorialWriteEffects,
  contentPlainWriteEffects,
} from "../../server/write-effects";
import { contentSubmissionTitleOf } from "./queue";
import { contentSubmissionRevision, findSubmissionModel } from "./submissions";

const STATUS: Record<ContentSubmissionDecisionCode, 403 | 404 | 409> = {
  decided: 409,
  forbidden: 403,
  gone: 409,
  notFound: 404,
  stale: 409,
};

export class ContentSubmissionDecisionError extends Error {
  constructor(code: ContentSubmissionDecisionCode, message?: string) {
    super(message ?? `The submission cannot be decided: ${code}.`);
    this.name = "ContentSubmissionDecisionError";
    this.code = code;
    this.status = STATUS[code];
  }

  readonly code: ContentSubmissionDecisionCode;
  readonly status: 403 | 404 | 409;
}

const lockRecord = async (
  tx: ContentDatabase,
  model: AnyContentModel,
  id: ContentId,
): Promise<null | Record<string, unknown>> => {
  const definition = contentDefinitionOf(model);
  const columns = model.columns as Record<string, PgColumn>;
  const table: PgTable = model.table;
  const source = contentContainerSourceOf(definition);
  const [row] = await tx
    .select({
      id: columns.id,
      publishedAt: columns.publishedAt,
      status: columns.status,
      updatedAt: columns.updatedAt,
      ...(definition.editorial.enabled ? { version: columns.version } : {}),
      ...(definition.thread.enabled ? { deletedAt: columns.deletedAt } : {}),
      ...(source && columns[source.name]
        ? { [source.name]: columns[source.name] }
        : {}),
    })
    .from(table)
    .where(eq(columns.id, id))
    .limit(1)
    .for("update");

  return row ?? null;
};

type Applied =
  | {
      changedFields: string[];
      kind: "plain";
      operation: "publish" | "update";
      row: Record<string, unknown>;
    }
  | {
      kind: "editorial";
      outcome: ContentEditorialOutcome<AnyContentTypeDefinition> | null;
    }
  | { kind: "none" };

const applyApproval = async (
  c: Context,
  tx: ContentDatabase,
  {
    actor,
    id,
    model,
    pluginId,
    revision,
    row,
    submission,
  }: {
    actor: ContentActor;
    id: ContentId;
    model: AnyContentModel;
    pluginId: string;
    revision: string | undefined;
    row: Record<string, unknown>;
    submission: ContentSubmissionRow;
  },
): Promise<Applied> => {
  const definition = contentDefinitionOf(model);
  const editorial = definition.editorial.enabled;

  if (submission.kind === "create") {
    if (row.status === "published") return { kind: "none" };
    // Both rows are locked, so what is published is what was reviewed.
    if (
      revision !== undefined &&
      revision !== contentSubmissionRevision(definition, submission, row)
    ) {
      throw new ContentSubmissionDecisionError("stale");
    }

    if (editorial) {
      const service = model.editorialService?.(c, { pluginId });

      return {
        kind: "editorial",
        outcome: (await service?.publish(id, { actor, tx })) ?? null,
      };
    }

    const published = await publicationMethods(
      definition,
      model.service(c),
    ).publish(id, { tx });

    return published
      ? {
          changedFields: [],
          kind: "plain",
          operation: "publish",
          row: published.row,
        }
      : { kind: "none" };
  }

  try {
    if (editorial) {
      if (row.version !== submission.baseVersion) {
        throw new ContentSubmissionDecisionError("stale");
      }
      const service = model.editorialService?.(c, { pluginId });

      return {
        kind: "editorial",
        outcome:
          (await service?.update(id, submission.values, {
            actor,
            expectedVersion: submission.baseVersion ?? 0,
            tx,
          })) ?? null,
      };
    }

    const base = submission.baseUpdatedAt?.getTime();
    if (
      base !== undefined &&
      (row.updatedAt as Date | undefined)?.getTime() !== base
    ) {
      throw new ContentSubmissionDecisionError("stale");
    }
    const updated = await model
      .service(c)
      .update(id, submission.values, { tx });

    return updated
      ? {
          changedFields: updated.changedFields,
          kind: "plain",
          operation: "update",
          row: updated.row,
        }
      : { kind: "none" };
  } catch (error) {
    if (error instanceof ContentVersionConflict) {
      throw new ContentSubmissionDecisionError("stale");
    }
    if (error instanceof ContentInputError) {
      throw new ContentSubmissionDecisionError("stale", error.message);
    }
    throw error;
  }
};

export interface ContentSubmissionDecision {
  decision: "approve" | "reject";
  id: number;
  /**
   * For a new record with a requested publication time: publish it now on
   * approval instead of booking the requested time. Only meant for a request
   * whose time has passed - the reviewer confirms it in the UI.
   */
  publishNow?: boolean;
  reason?: null | string;
  reviewerId: number;
  /**
   * The `revision` of the submission the reviewer read. Pass it whenever a
   * person approves: a new record's author may edit the draft while it waits,
   * and without it the approval publishes the draft as it is now, unread.
   */
  revision?: string;
}

/**
 * Approves or rejects one submission.
 *
 * The submission row is locked first and must still be `pending`, so two
 * moderators deciding at once get one success and one `decided`. The record is
 * locked next, its container is resolved again from the row - wherever it
 * lives now - and `can_approve` is checked against that container. Approving a
 * create publishes the draft, and answers `stale` if it is no longer the
 * `revision` that was reviewed; approving an edit applies the proposal against
 * the version it was made from, and answers `stale` if the record moved since.
 * Nobody approves their own submission that a sanction asked for.
 */
export const decideContentSubmission = async (
  c: Context,
  {
    decision,
    id,
    publishNow = false,
    reason = null,
    reviewerId,
    revision,
  }: ContentSubmissionDecision,
): Promise<ContentSubmissionRow> => {
  const actor: ContentActor = { type: "api", userId: reviewerId };

  const result = await c.get("db").transaction(async tx => {
    // First, like every content write: the member's row comes before content.
    const standing = await lockContentAuthorStanding(tx, reviewerId);
    const [submission] = await tx
      .select()
      .from(core_content_submissions)
      .where(eq(core_content_submissions.id, id))
      .limit(1)
      .for("update");
    if (!submission) throw new ContentSubmissionDecisionError("notFound");
    if (submission.status !== "pending") {
      throw new ContentSubmissionDecisionError("decided");
    }
    // What a sanction sent to review needs another person, even once the
    // sanction is over - and while one applies, so does everything of theirs.
    if (
      decision === "approve" &&
      submission.authorId === reviewerId &&
      (submission.requirement !== null || standing !== "allowed")
    ) {
      throw new ContentSubmissionDecisionError("forbidden");
    }

    const cancel = async () => {
      await tx
        .update(core_content_submissions)
        .set({ decidedAt: new Date(), status: "cancelled" })
        .where(eq(core_content_submissions.id, submission.id));
      await recordContentApprovalResolved(c, tx, submission);

      return { kind: "gone" as const };
    };

    const model = findSubmissionModel(c, submission);
    const definition = model ? contentDefinitionOf(model) : null;
    const itemId = definition
      ? parseContentId(definition.idStrategy, submission.itemId)
      : null;
    if (!model || !definition || itemId === null) return await cancel();

    const row = await lockRecord(tx, model, itemId);
    if (!row || row.deletedAt != null) return await cancel();

    const container = await resolveContentRowContainer(c, tx, definition, row);
    const allowed = await canModerateContent(c, {
      container,
      definition,
      permission: CONTENT_PERMISSIONS.approve,
      pluginId: submission.pluginId,
    });
    if (!allowed) throw new ContentSubmissionDecisionError("forbidden");

    // A moderator's decision, in the container's moderation scope.
    const scope = container
      ? { family: container.definition.id, id: String(container.container.id) }
      : null;
    // A new record its author asked to publish later: approving books that
    // time - or holds it when the time has already passed - and never
    // publishes early. Publishing a late one now is the reviewer's explicit,
    // confirmed choice (`publishNow`).
    const requested =
      decision === "approve" &&
      submission.kind === "create" &&
      submission.requestedPublishAt !== null &&
      submission.authorId !== null &&
      row.status !== "published" &&
      !publishNow
        ? {
            authorId: submission.authorId,
            publishAt: submission.requestedPublishAt,
          }
        : null;
    let held: ContentMemberScheduleHeld | null = null;
    let booked: ContentScheduleRow | null = null;
    const applied: Applied = await withAuditContext(
      c,
      { area: "moderator", scope },
      async () => {
        if (requested) {
          const late = requested.publishAt.getTime() <= Date.now();
          booked = await bookContentMemberSchedule(c, tx, {
            containerId: container?.container.id ?? null,
            definition,
            hold: late ? "late_approval" : null,
            itemId,
            itemVersion: typeof row.version === "number" ? row.version : 1,
            ownerId: requested.authorId,
            pluginId: submission.pluginId,
            publishAt: requested.publishAt,
            submissionId: submission.id,
            timeZone: submission.requestedTimeZone,
          });
          if (late) {
            held = await holdContentMemberSchedule(c, tx, {
              definition,
              reason: "late_approval",
              row: booked,
              title: contentSubmissionTitleOf(definition, submission.values),
            });
          }

          return { kind: "none" } as const;
        }

        return decision === "approve"
          ? await applyApproval(c, tx, {
              actor,
              id: itemId,
              model,
              pluginId: submission.pluginId,
              revision,
              row,
              submission,
            })
          : { kind: "none" };
      },
    );

    const [decided] = await tx
      .update(core_content_submissions)
      .set({
        containerDefinitionId:
          container?.definition.id ?? submission.containerDefinitionId,
        containerId: container?.container.id ?? submission.containerId,
        decidedAt: new Date(),
        reason: decision === "reject" ? reason : null,
        reviewerId,
        revisionId:
          applied.kind === "editorial"
            ? (applied.outcome?.revisionId ?? null)
            : null,
        status: decision === "approve" ? "approved" : "rejected",
      })
      .where(eq(core_content_submissions.id, submission.id))
      .returning();
    // In the deciding transaction, so the submitter is told exactly when the
    // decision commits - and the moderators' "waiting" items go with it.
    await recordContentModerationDecision(c, tx, decided);
    await recordContentApprovalResolved(c, tx, decided);

    await writeAuditLog(
      c,
      {
        action: `submission.${decision === "approve" ? "approved" : "rejected"}`,
        actor,
        area: "moderator",
        contentTypeId: definition.id,
        metadata: {
          contentId: submission.itemId,
          kind: submission.kind,
          ...(decision === "reject" ? { withReason: Boolean(reason) } : {}),
          ...(submission.requestedPublishAt
            ? {
                requestedPublishAt: submission.requestedPublishAt.toISOString(),
                ...(requested
                  ? { booked: true }
                  : decision === "approve"
                    ? { publishedNow: true }
                    : {}),
              }
            : {}),
        },
        pluginId: submission.pluginId,
        scope,
        target: {
          id: submission.id,
          label: contentAuditLabel(definition, row),
          type: "submission",
        },
      },
      tx,
    );

    return {
      applied,
      booked: booked as ContentScheduleRow | null,
      decided,
      held: held as ContentMemberScheduleHeld | null,
      kind: "decided" as const,
      model,
    };
  });

  if (result.kind === "gone") {
    throw new ContentSubmissionDecisionError("gone");
  }

  const { applied, booked, decided, held, model } = result;
  if (booked) {
    await emitContentEvent(
      c,
      contentDefinitionOf(model),
      "scheduled",
      {
        action: "publish",
        actorUserId: reviewerId,
        contentId: booked.itemId,
        origin: "member",
        scheduledFor: booked.scheduledFor,
        scheduleId: booked.id,
      } as never,
      { pluginId: decided.pluginId },
    );
  }
  await emitContentMemberScheduleHeld(c, held);
  if (applied.kind === "editorial") {
    await contentEditorialWriteEffects(c, model, {
      outcomes: [applied.outcome],
      pluginId: decided.pluginId,
    });
  } else if (applied.kind === "plain") {
    await contentPlainWriteEffects(c, model, {
      changedFields: applied.changedFields,
      operation: applied.operation,
      pluginId: decided.pluginId,
      row: applied.row,
    });
  }

  const payload = {
    authorId: decided.authorId,
    containerId: decided.containerId,
    contentId: decided.itemId,
    contentTypeId: decided.contentTypeId,
    kind: decided.kind,
    pluginId: decided.pluginId,
    reviewerId,
    submissionId: decided.id,
  };
  if (decided.status === "approved") {
    await c.get("events").emit(contentApprovalApprovedEvent, payload);
  } else {
    await c.get("events").emit(contentApprovalRejectedEvent, {
      ...payload,
      reason: decided.reason,
    });
  }

  return decided;
};
