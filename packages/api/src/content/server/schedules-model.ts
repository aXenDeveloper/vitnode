import type { Context } from "hono";

import { and, asc, desc, eq, inArray, lt, notInArray, sql } from "drizzle-orm";

import type { ContentId } from "../ids";
import type {
  ContentSchedule,
  ContentScheduleAction,
  ContentScheduleOrigin,
  ContentScheduleStatus,
} from "../schedules";
import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import { core_content_schedules } from "../../database/content";
import { core_users } from "../../database/users";
import { contentScheduleQueueTask } from "../../modules/content/tasks/content-schedule.task";
import { CONTENT_SCHEDULE_CODES } from "../const";
import { ContentScheduleError } from "../errors";
import { contentIdKey } from "../ids";
import { contentScheduleTimingError } from "../schedules";
import { resolveContentActor } from "./actor";
import { recordContentAudit } from "./audit";

/** A schedule row claimed for execution, with everything the handler needs. */
export interface ClaimedContentSchedule {
  action: ContentScheduleAction;
  /** The container a `member` schedule was booked in. */
  containerId: null | number;
  contentTypeId: string;
  createdBy: null | number;
  generation: number;
  id: number;
  itemId: string;
  /** The draft version a `member` schedule may publish. */
  itemVersion: null | number;
  /** `member` schedules are re-authorized as `ownerId` before they run. */
  origin: ContentScheduleOrigin;
  ownerId: null | number;
  pluginId: string;
  scheduledFor: Date;
  submissionId: null | number;
}

export const claimContentSchedule = async (
  tx: ContentDatabase,
  {
    generation,
    now = new Date(),
    scheduleId,
  }: {
    generation: number;
    now?: Date;
    scheduleId: number;
  },
): Promise<ClaimedContentSchedule | null> => {
  const [row] = await tx
    .select({
      action: core_content_schedules.action,
      containerId: core_content_schedules.containerId,
      contentTypeId: core_content_schedules.contentTypeId,
      createdBy: core_content_schedules.createdBy,
      generation: core_content_schedules.generation,
      id: core_content_schedules.id,
      itemId: core_content_schedules.itemId,
      itemVersion: core_content_schedules.itemVersion,
      origin: core_content_schedules.origin,
      ownerId: core_content_schedules.ownerId,
      pluginId: core_content_schedules.pluginId,
      scheduledFor: core_content_schedules.scheduledFor,
      status: core_content_schedules.status,
      submissionId: core_content_schedules.submissionId,
    })
    .from(core_content_schedules)
    .where(eq(core_content_schedules.id, scheduleId))
    .limit(1)
    .for("update");

  if (!row) return null;
  if (row.status !== "pending") return null;
  if (row.generation !== generation) return null;
  if (row.scheduledFor.getTime() > now.getTime()) return null;

  return {
    action: row.action,
    containerId: row.containerId ?? null,
    contentTypeId: row.contentTypeId,
    createdBy: row.createdBy,
    generation: row.generation,
    id: row.id,
    itemId: row.itemId,
    itemVersion: row.itemVersion ?? null,
    // A row written before origins existed reads as the staff schedule it is.
    origin: row.origin ?? "staff",
    ownerId: row.ownerId ?? null,
    pluginId: row.pluginId,
    scheduledFor: row.scheduledFor,
    submissionId: row.submissionId ?? null,
  };
};

export const settleContentSchedule = async (
  db: ContentDatabase,
  scheduleId: number,
  patch: {
    /** Only write when the row still holds this status. */
    expectedStatus?: ContentScheduleStatus;
    lastError?: null | string;
    status?: "cancelled" | "completed";
  },
): Promise<boolean> => {
  const rows = await db
    .update(core_content_schedules)
    .set({
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.status === "completed" ? { completedAt: new Date() } : {}),
      ...(patch.lastError === undefined ? {} : { lastError: patch.lastError }),
    })
    .where(
      patch.expectedStatus === undefined
        ? eq(core_content_schedules.id, scheduleId)
        : and(
            eq(core_content_schedules.id, scheduleId),
            eq(core_content_schedules.status, patch.expectedStatus),
          ),
    )
    .returning({ id: core_content_schedules.id });

  return rows.length > 0;
};

export const recordContentScheduleEffectsError = async (
  db: ContentDatabase,
  scheduleId: number,
  effectsError: null | string,
): Promise<void> => {
  await db
    .update(core_content_schedules)
    .set({ effectsError })
    .where(eq(core_content_schedules.id, scheduleId));
};

export interface ContentSchedulesModel {
  cancel: (
    itemId: ContentId,
    scheduleId: number,
  ) => Promise<null | { action: ContentScheduleAction }>;
  /** Pending and recent schedules for one record, newest first. */
  listForItem: (itemId: ContentId) => Promise<ContentSchedule[]>;
  /** Locks the record's pending rows, before a transaction locks the record. */
  lockPending: (itemId: ContentId, tx: ContentDatabase) => Promise<void>;
  /** Pending rows only, for the ordering rule. */
  pendingForItem: (
    itemId: ContentId,
    tx?: ContentDatabase,
  ) => Promise<{ action: ContentScheduleAction; scheduledFor: Date }[]>;
  recordError: (scheduleId: number, message: string) => Promise<void>;
  /**
   * Cancels any pending schedule for this `(item, action)` and inserts a new
   * one, in one transaction with its queue row - `tx` when given.
   */
  schedule: (input: {
    action: ContentScheduleAction;
    actorUserId: null | number;
    itemId: ContentId;
    now?: Date;
    scheduledFor: Date;
    tx?: ContentDatabase;
  }) => Promise<{ generation: number; id: number; scheduledFor: Date }>;
}

/** How many past schedules the AdminCP panel shows alongside the pending ones. */
const HISTORY_LIMIT = 10;

export const createContentSchedulesModel = ({
  c,
  definition,
  pluginId,
}: {
  c: Context;
  definition: AnyContentTypeDefinition;
  pluginId: string;
}): ContentSchedulesModel => {
  const contentTypeId = definition.id;

  const scope = (itemId: ContentId) =>
    and(
      eq(core_content_schedules.pluginId, pluginId),
      eq(core_content_schedules.contentTypeId, contentTypeId),
      eq(core_content_schedules.itemId, contentIdKey(itemId)),
    );

  const pendingForItem = async (itemId: ContentId, tx?: ContentDatabase) =>
    await (tx ?? c.get("db"))
      .select({
        action: core_content_schedules.action,
        scheduledFor: core_content_schedules.scheduledFor,
      })
      .from(core_content_schedules)
      .where(and(scope(itemId), eq(core_content_schedules.status, "pending")));

  return {
    cancel: async (itemId, scheduleId) =>
      await c.get("db").transaction(async tx => {
        const [row] = await tx
          .update(core_content_schedules)
          .set({ status: "cancelled" })
          .where(
            and(
              scope(itemId),
              eq(core_content_schedules.id, scheduleId),
              // Only a pending one can be cancelled. Re-cancelling a completed
              // schedule would rewrite history to say it never ran.
              eq(core_content_schedules.status, "pending"),
            ),
          )
          .returning({
            action: core_content_schedules.action,
            scheduledFor: core_content_schedules.scheduledFor,
          });
        if (!row) return null;

        await recordContentAudit(c, tx, {
          action: "schedule_cancelled",
          actor: resolveContentActor(c),
          definition,
          itemId,
          metadata: {
            scheduleAction: row.action,
            scheduledFor: row.scheduledFor,
            scheduleId,
          },
          pluginId,
        });

        return { action: row.action };
      }),

    listForItem: async itemId => {
      const rows = await c
        .get("db")
        .select({
          action: core_content_schedules.action,
          actorName: core_users.name,
          completedAt: core_content_schedules.completedAt,
          createdAt: core_content_schedules.createdAt,
          createdBy: core_content_schedules.createdBy,
          effectsError: core_content_schedules.effectsError,
          holdReason: core_content_schedules.holdReason,
          id: core_content_schedules.id,
          lastError: core_content_schedules.lastError,
          origin: core_content_schedules.origin,
          scheduledFor: core_content_schedules.scheduledFor,
          status: core_content_schedules.status,
        })
        .from(core_content_schedules)
        .leftJoin(
          core_users,
          eq(core_users.id, core_content_schedules.createdBy),
        )
        .where(scope(itemId))
        // Pending first whatever their date, then the rest newest first.
        .orderBy(
          sql`case when ${core_content_schedules.status} = 'pending' then 0 else 1 end`,
          desc(core_content_schedules.scheduledFor),
        )
        .limit(HISTORY_LIMIT);

      return rows;
    },

    lockPending: async (itemId, tx) => {
      await tx
        .select({ id: core_content_schedules.id })
        .from(core_content_schedules)
        .where(and(scope(itemId), eq(core_content_schedules.status, "pending")))
        .orderBy(asc(core_content_schedules.id))
        .for("update");
    },

    pendingForItem,

    schedule: async ({
      action,
      actorUserId,
      itemId,
      now = new Date(),
      scheduledFor,
      tx: outer,
    }) => {
      // The route only exists for a schedulable content type, so this can only
      // fire on a direct call.
      if (!definition.editorial.scheduling.enabled) {
        throw new ContentScheduleError(
          `This content type has no scheduling, so there is no "${action}" to schedule.`,
          { code: CONTENT_SCHEDULE_CODES.unsupported, contentTypeId },
        );
      }

      const write = async (tx: ContentDatabase) => {
        const pending = await pendingForItem(itemId, tx);

        const timing = contentScheduleTimingError({
          action,
          now,
          // The row about to be replaced is not a constraint on its replacement.
          pending: pending.filter(entry => entry.action !== action),
          scheduledFor,
        });
        if (timing) {
          throw new ContentScheduleError(
            timing === CONTENT_SCHEDULE_CODES.order
              ? "An unpublish has to be scheduled after the publish that is already pending."
              : "That time has already passed.",
            { code: timing, contentTypeId },
          );
        }

        // Cancel-then-insert: the old row stays in the history.
        // A member's held request for the same action is replaced too: staff
        // deciding when the record goes live is the newer plan.
        const [previous] = await tx
          .update(core_content_schedules)
          .set({ status: "cancelled" })
          .where(
            and(
              scope(itemId),
              eq(core_content_schedules.action, action),
              inArray(core_content_schedules.status, ["pending", "held"]),
            ),
          )
          .returning({ generation: core_content_schedules.generation });

        const generation = (previous?.generation ?? 0) + 1;

        const [row] = await tx
          .insert(core_content_schedules)
          .values({
            action,
            contentTypeId,
            createdBy: actorUserId,
            generation,
            itemId: contentIdKey(itemId),
            pluginId,
            scheduledFor,
          })
          .returning({ id: core_content_schedules.id });

        // Dispatched inside the transaction, so a schedule row can never exist
        // without the task that executes it - and the task carries a pointer
        // rather than data, because every value is re-read under a lock anyway.
        await c
          .get("queue")
          .dispatch(
            contentScheduleQueueTask,
            { generation, scheduleId: row.id },
            { availableAt: scheduledFor, tx },
          );

        await recordContentAudit(c, tx, {
          action: "scheduled",
          actor: resolveContentActor(c),
          definition,
          itemId,
          metadata: {
            ...(previous ? { replacedPending: true } : {}),
            scheduleAction: action,
            scheduledFor,
            scheduleId: row.id,
          },
          pluginId,
        });

        return { generation, id: row.id, scheduledFor };
      };

      return outer
        ? await write(outer)
        : await c.get("db").transaction(async tx => await write(tx));
    },

    recordError: async (scheduleId, message) => {
      await c
        .get("db")
        .update(core_content_schedules)
        .set({ lastError: message })
        .where(eq(core_content_schedules.id, scheduleId));
    },
  };
};

/**
 * Removes schedules that no longer describe anything: settled rows past the
 * retention window, and rows for a content type that is no longer registered or
 * has `scheduling` turned off.
 */
export const pruneContentSchedules = async ({
  db,
  knownContentTypeIds,
  olderThan,
}: {
  db: ContentDatabase;
  knownContentTypeIds: string[];
  olderThan: Date;
}): Promise<{ orphaned: number; settled: number }> => {
  const settled = await db
    .delete(core_content_schedules)
    .where(
      and(
        inArray(core_content_schedules.status, ["cancelled", "completed"]),
        lt(core_content_schedules.updatedAt, olderThan),
      ),
    )
    .returning({ id: core_content_schedules.id });

  // Empty means no content type schedules any more, so every remaining row is
  // an orphan, and `notInArray` with an empty array is not valid SQL.
  const orphaned = await db
    .delete(core_content_schedules)
    .where(
      knownContentTypeIds.length === 0
        ? sql`true`
        : notInArray(core_content_schedules.contentTypeId, knownContentTypeIds),
    )
    .returning({ id: core_content_schedules.id });

  return { orphaned: orphaned.length, settled: settled.length };
};
