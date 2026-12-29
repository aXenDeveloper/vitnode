import type { Context } from "hono";

import type { ContentId } from "@/content/ids";
import type { ContentEditorialOutcome } from "@/content/server/editorial-service";
import type { ContentScheduleEffectsPayload } from "@/content/server/schedule-effects";
import type { AnyContentTypeDefinition } from "@/content/types";

import { contentIdFromKey } from "@/content/ids";
import { CONTENT_SYSTEM_ACTOR } from "@/content/server/actor";
import { isForcedScheduledPublication } from "@/content/server/author-standing";
import {
  checkContentMemberSchedulePublish,
  type ContentMemberScheduleHeld,
  emitContentMemberScheduleHeld,
  holdContentMemberSchedule,
} from "@/content/server/member-schedules";
import { contentDefinitionOf, findContentModel } from "@/content/server/model";
import {
  claimContentSchedule,
  settleContentSchedule,
} from "@/content/server/schedules-model";
import { isContentBaseRowPublic } from "@/content/server/visibility";
import { AUDIT_SYSTEM_ACTOR, withAuditContext } from "@/lib/audit/context";
import { describeError } from "@/lib/error-details";
import { contentScheduleEffectsQueueTask } from "@/modules/content/tasks/content-schedule-effects.task";

/** What the run decided, so the task logs something worth reading. */
export interface ContentScheduleOutcome {
  reason?: string;
  status: "executed" | "held" | "skipped" | "unregistered";
}

class ContentScheduleSettlementError extends Error {
  constructor(scheduleId: number) {
    super(
      `Schedule ${scheduleId} was no longer pending at settlement time. Rolling the transition back.`,
    );

    this.name = "ContentScheduleSettlementError";
  }
}

type ScheduleTransaction =
  | { contentTypeId: string; kind: "unregistered" }
  | { effects: ContentScheduleEffectsPayload; kind: "executed" }
  | { held: ContentMemberScheduleHeld | null; kind: "held"; reason: string }
  | { kind: "skipped"; reason: string };

const slugOf = (
  definition: AnyContentTypeDefinition,
  row: null | Record<string, unknown> | undefined,
): null | string => {
  if (!definition.publicApi.enabled) return null;

  const value = row?.[definition.publicApi.slugField];

  return typeof value === "string" ? value : null;
};

/**
 * Everything the announcements need, frozen at the moment the transition
 * committed.
 *
 * `wasPublic` is derived rather than read back: the transition guards on the
 * state it is leaving (`status <> 'published'` to publish, `= 'published'` to
 * unpublish), so a *changed* publish came from a draft and a changed unpublish
 * from a published row. A `SELECT` outside the lock could read someone else's
 * write instead.
 */
const effectsPayload = ({
  claimed,
  definition,
  outcome,
  pluginId,
}: {
  claimed: {
    action: "publish" | "unpublish";
    createdBy: null | number;
    id: number;
    itemId: ContentId;
  };
  definition: AnyContentTypeDefinition;
  outcome: ContentEditorialOutcome<AnyContentTypeDefinition>;
  pluginId: string;
}): ContentScheduleEffectsPayload => {
  const row = outcome.row as unknown as Record<string, unknown>;

  return {
    changedFields: [...outcome.changedFields] as string[],
    contentTypeId: definition.id,
    itemId: claimed.itemId,
    operation: claimed.action,
    pluginId,
    // A publish and an unpublish move `status`, never a field value, so the
    // slug the record answered to before is the one it answers to now. Carried
    // anyway, because the cache bridge takes a list and a future action that
    // *does* move it should not need this file to change.
    previousSlug: outcome.previousSlug ?? slugOf(definition, row),
    revisionId: outcome.revisionId,
    row: JSON.parse(
      JSON.stringify(row),
    ) as ContentScheduleEffectsPayload["row"],
    scheduleId: claimed.id,
    scheduledBy: claimed.createdBy,
    version: outcome.version,
    wasPublic: isContentBaseRowPublic({
      ...row,
      status: claimed.action === "unpublish" ? "published" : "draft",
    }),
  };
};

/**
 * Runs one scheduled transition, or decides not to.
 *
 * **One transaction, from the claim to the commit.** The `FOR UPDATE` taken by
 * `claimContentSchedule` is held until the transition, its revision, the
 * settlement *and* the effects task have all committed - so a concurrent cancel
 * either wins outright (before the claim) or waits and then finds the schedule
 * already `completed`. An administrator is never told a cancel worked for an
 * article that then goes live.
 *
 * What is deliberately **not** in the transaction: the event, the search write
 * and the cache bridge. They talk to systems a rollback cannot reach, so they
 * are handed to `content-schedule-effects` - a queue row written in this same
 * transaction, and therefore present exactly when the transition committed.
 *
 * Almost every guard here is a **silent no-op**, and that is the design rather
 * than laziness: each one describes a schedule that is no longer the plan -
 * cancelled, rescheduled, or already run. Throwing would send the queue into a
 * retry loop over a decision that is never going to change.
 */
export const executeContentSchedule = async (
  c: Context,
  { generation, scheduleId }: { generation: number; scheduleId: number },
): Promise<ContentScheduleOutcome> => {
  const db = c.get("db");

  let result: ScheduleTransaction;
  try {
    result = await db.transaction(async (tx): Promise<ScheduleTransaction> => {
      const claimed = await claimContentSchedule(tx, {
        generation,
        scheduleId,
      });

      if (!claimed) {
        return {
          kind: "skipped",
          reason: "not pending, superseded, or not yet due",
        };
      }

      const entry = findContentModel(
        c.get("core").contentModels,
        claimed.contentTypeId,
      );
      const editorialService = entry?.model.editorialService;

      // The plugin was removed, or the content type dropped its editorial
      // block. There is nothing to publish and there never will be, so cancel
      // rather than retrying until the queue gives up - an error every ten
      // minutes forever is not a useful way to report a config change.
      if (!entry || !editorialService) {
        await settleContentSchedule(tx, claimed.id, {
          expectedStatus: "pending",
          lastError: `Content type "${claimed.contentTypeId}" is no longer registered with an editorial workflow.`,
          status: "cancelled",
        });

        return { contentTypeId: claimed.contentTypeId, kind: "unregistered" };
      }

      const { model, pluginId } = entry;
      const definition = contentDefinitionOf(model);

      const itemId = contentIdFromKey(definition.idStrategy, claimed.itemId);
      if (itemId === null) {
        await settleContentSchedule(tx, claimed.id, {
          expectedStatus: "pending",
          lastError: `Schedule ${claimed.id} names "${claimed.itemId}", which is not a ${definition.idStrategy} identifier of "${claimed.contentTypeId}".`,
          status: "cancelled",
        });

        return { kind: "skipped", reason: "not an identifier of this type" };
      }

      // The system carries out what staff booked, so a sanction the booker got
      // since does not stop it: cancel the schedule for that. But a record that a
      // sanction sent to review needs another person, whoever presses the button.
      if (
        claimed.action === "publish" &&
        claimed.createdBy !== null &&
        (await isForcedScheduledPublication(tx, model, {
          id: itemId,
          userId: claimed.createdBy,
        }))
      ) {
        await settleContentSchedule(tx, claimed.id, {
          expectedStatus: "pending",
          lastError:
            "The record waits for another person's approval, so its author's schedule cannot publish it.",
          status: "cancelled",
        });

        return { kind: "skipped", reason: "waits for approval" };
      }

      // A member's own request runs only if its author could still publish
      // it now - decided here, under the claim's lock, as that author. A
      // refusal is a hold for the author to resolve, never a retry: the
      // answer will not change on its own.
      if (claimed.origin === "member" && claimed.action === "publish") {
        const check = await checkContentMemberSchedulePublish(c, tx, {
          claimed,
          itemId,
          model,
          pluginId,
        });
        if (check.reason) {
          const held = await holdContentMemberSchedule(c, tx, {
            definition,
            reason: check.reason,
            row: { ...claimed, pluginId },
            title: check.title,
          });

          return { held, kind: "held", reason: check.reason };
        }
      }

      // Executed by the system, and audited as such: whoever booked the
      // schedule did not press the button now. Their id, the schedule and the
      // trigger ride along in the entry's metadata. The entry is written in this
      // transaction, so a rolled-back or retried run leaves none, and the claim
      // above means a settled schedule never runs - or is audited - twice.
      const outcome = await withAuditContext(
        c,
        {
          actor: AUDIT_SYSTEM_ACTOR,
          area: "system",
          correlationId: `schedule:${claimed.id}`,
          metadata: {
            scheduledByUserId: claimed.createdBy,
            scheduleId: claimed.id,
            trigger: "scheduled_task",
            // The requested time, audited apart from the actual publication
            // time the record itself carries.
            ...(claimed.origin === "member"
              ? {
                  origin: "member",
                  ownerId: claimed.ownerId,
                  requestedFor: claimed.scheduledFor.toISOString(),
                }
              : {}),
          },
        },
        async () =>
          await editorialService(c, { pluginId })[claimed.action](itemId, {
            // No fake user id anywhere. Who *asked* for this is on the schedule
            // row and travels in the event as `scheduledBy`.
            actor: CONTENT_SYSTEM_ACTOR,
            tx,
          }),
      );

      // Settled whatever happened. A record that was deleted first, or is
      // already in the state the schedule wanted, is still a schedule that
      // has had its answer - leaving it pending would retry it forever.
      if (
        !(await settleContentSchedule(tx, claimed.id, {
          expectedStatus: "pending",
          lastError: null,
          status: "completed",
        }))
      ) {
        throw new ContentScheduleSettlementError(claimed.id);
      }

      if (!outcome) {
        return { kind: "skipped", reason: "record no longer exists" };
      }
      if (!outcome.changed) {
        return { kind: "skipped", reason: "already in that state" };
      }

      const effects = effectsPayload({
        claimed: { ...claimed, itemId },
        definition,
        outcome,
        pluginId,
      });

      // In the transaction, so the announcement task exists if and only if
      // the transition it announces committed. A crash a millisecond later
      // loses nothing: the row is durable and the queue will drain it.
      await c
        .get("queue")
        .dispatch(contentScheduleEffectsQueueTask, effects, { tx });

      return { effects, kind: "executed" };
    });
  } catch (error) {
    // Outside the rolled-back transaction, and guarded on `pending`: by now the
    // lock is gone, so a cancel may legitimately have won the row.
    await settleContentSchedule(db, scheduleId, {
      expectedStatus: "pending",
      lastError: describeError(error),
    });

    // Rethrown on purpose: this one *is* worth retrying, and the queue's
    // backoff is the retry policy.
    throw error;
  }

  if (result.kind === "unregistered") {
    return { reason: result.contentTypeId, status: "unregistered" };
  }
  if (result.kind === "skipped") {
    return { reason: result.reason, status: "skipped" };
  }
  if (result.kind === "held") {
    await emitContentMemberScheduleHeld(c, result.held);

    return { reason: result.reason, status: "held" };
  }

  return { status: "executed" };
};
