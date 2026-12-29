import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import {
  and,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
} from "drizzle-orm";

import type { ContentScheduleRow } from "../../database/content";
import type { ContentSubmissionRow } from "../approvals/server/submissions";
import type { ContentId } from "../ids";
import type {
  ContentMemberScheduleCode,
  ContentMemberScheduleHoldReason,
  ContentMemberScheduleRequest,
  ContentMemberScheduleState,
} from "../member-schedules";
import type { AnyContentTypeDefinition } from "../types";
import type { AnyContentModel } from "./model";
import type { ContentDatabase } from "./service";

import { core_content_schedules } from "../../database/content";
import { core_content_submissions } from "../../database/content-submissions";
import { core_cron } from "../../database/cron";
import { core_languages } from "../../database/languages";
import { core_roles } from "../../database/roles";
import {
  core_users,
  core_users_role_grants,
  core_users_secondary_roles,
} from "../../database/users";
import { contentMemberScheduleHeldEvent } from "../../events/content-member-schedules";
import { isCronJobOverdue } from "../../lib/api/cron-health";
import { resolveStaffPermissions } from "../../lib/check-staff-permission";
import { findActiveSuspension } from "../../lib/moderation/warnings/suspension";
import { contentScheduleHeldNotification } from "../../lib/notifications/core-types";
import { getUserById } from "../../models/user/get-user-by-id";
import { contentScheduleQueueTask } from "../../modules/content/tasks/content-schedule.task";
import { decideContentAccessForScopes } from "../access/server/decide";
import {
  contentAccessSourceOf,
  contentRecordAccessScopes,
} from "../access/server/source";
import { contentSubmissionTitleOf } from "../approvals/server/queue";
import { CONTENT_PERMISSIONS } from "../const";
import { contentContainerSourceOf } from "../containers/association";
import {
  effectiveContentPolicy,
  hasContentModeratorPermission,
  resolveContentRowContainer,
} from "../containers/server/policy";
import { contentIdKey } from "../ids";
import {
  canonicalContentScheduleTimeZone,
  CONTENT_MEMBER_SCHEDULE_CODES,
  CONTENT_MEMBER_SCHEDULE_LIMITS,
  contentMemberScheduleTimingError,
  parseContentMemberScheduleInstant,
} from "../member-schedules";
import { resolveContentActor } from "./actor";
import { recordContentAudit } from "./audit";
import { runContentFilters } from "./filters";
import { contentDefinitionOf } from "./model";
import { recordContentApprovalResolved } from "./notifications/intents";

const STATUS_OF: Record<
  ContentMemberScheduleCode,
  400 | 403 | 404 | 409 | 503
> = {
  CONTENT_MEMBER_SCHEDULE_CONFLICT: 409,
  CONTENT_MEMBER_SCHEDULE_INVALID_TIME: 400,
  CONTENT_MEMBER_SCHEDULE_INVALID_TIME_ZONE: 400,
  CONTENT_MEMBER_SCHEDULE_NOT_ALLOWED: 403,
  CONTENT_MEMBER_SCHEDULE_NOT_FOUND: 404,
  CONTENT_MEMBER_SCHEDULE_QUOTA: 409,
  CONTENT_MEMBER_SCHEDULE_RUNNER_UNAVAILABLE: 503,
  CONTENT_MEMBER_SCHEDULE_TOO_LATE: 400,
  CONTENT_MEMBER_SCHEDULE_TOO_SOON: 400,
};

/** A refused member schedule request, with the HTTP status it maps to. */
export class ContentMemberScheduleError extends Error {
  constructor(code: ContentMemberScheduleCode, message: string) {
    super(message);
    this.name = "ContentMemberScheduleError";
    this.code = code;
    this.status = STATUS_OF[code];
  }

  readonly code: ContentMemberScheduleCode;
  readonly status: 400 | 403 | 404 | 409 | 503;
}

const refuse = (code: ContentMemberScheduleCode, message: string): never => {
  throw new ContentMemberScheduleError(code, message);
};

// ---------------------------------------------------------------------------
// Who may schedule
// ---------------------------------------------------------------------------

export interface ContentMemberScheduleGrant {
  /** Any of the member's effective roles has "Allow scheduling own content". */
  allowed: boolean;
  /** Their effective role ids, with expired temporary grants left out. */
  roleIds: number[];
  /** `null` when the account no longer exists. */
  user: null | { id: number; roleId: number };
}

/**
 * A member's roles as they stand at `now`, read from the database: the
 * primary role and every secondary role, minus temporary grants whose time is
 * up even if the job that ends them has not run yet. An expired temporary
 * primary role counts as the role it will be restored to.
 */
export const resolveContentMemberScheduleGrant = async (
  db: ContentDatabase,
  userId: number,
  now: Date = new Date(),
): Promise<ContentMemberScheduleGrant> => {
  const [user] = await db
    .select({ id: core_users.id, roleId: core_users.roleId })
    .from(core_users)
    .where(eq(core_users.id, userId))
    .limit(1);
  if (!user) return { allowed: false, roleIds: [], user: null };

  const [grants, secondary] = await Promise.all([
    db
      .select({
        expiresAt: core_users_role_grants.expiresAt,
        id: core_users_role_grants.id,
        previousRoleId: core_users_role_grants.previousRoleId,
        roleId: core_users_role_grants.roleId,
        slot: core_users_role_grants.slot,
      })
      .from(core_users_role_grants)
      .where(
        and(
          eq(core_users_role_grants.userId, userId),
          isNull(core_users_role_grants.endedAt),
        ),
      ),
    db
      .select({
        grantId: core_users_secondary_roles.grantId,
        roleId: core_users_secondary_roles.roleId,
      })
      .from(core_users_secondary_roles)
      .where(eq(core_users_secondary_roles.userId, userId)),
  ]);

  const expired = grants.filter(
    grant =>
      grant.expiresAt !== null && grant.expiresAt.getTime() <= now.getTime(),
  );
  const expiredIds = new Set(expired.map(grant => grant.id));
  const expiredPrimary = expired.find(
    grant => grant.slot === "primary" && grant.roleId === user.roleId,
  );
  const primary = expiredPrimary ? expiredPrimary.previousRoleId : user.roleId;

  const roleIds = [
    ...new Set([
      ...(primary === null ? [] : [primary]),
      ...secondary
        .filter(row => row.grantId === null || !expiredIds.has(row.grantId))
        .map(row => row.roleId),
    ]),
  ].sort((a, b) => a - b);

  const roles =
    roleIds.length === 0
      ? []
      : await db
          .select({ allow: core_roles.allowScheduleOwnContent })
          .from(core_roles)
          .where(inArray(core_roles.id, roleIds));

  return {
    allowed: roles.some(role => role.allow),
    roleIds,
    user: { id: user.id, roleId: primary ?? user.roleId },
  };
};

/**
 * Whether scheduled work will actually run: the queue's cron job has run
 * within its grace window, or - before its first run - an in-process cron
 * adapter is configured. Without one, a booked time would silently pass, so
 * new member schedules are refused rather than accepted and missed.
 */
export const contentSchedulerRunnerUsable = async (
  c: Context,
  now: Date = new Date(),
): Promise<boolean> => {
  const [job] = await c
    .get("db")
    .select({
      createdAt: core_cron.createdAt,
      lastRun: core_cron.lastRun,
      schedule: core_cron.schedule,
    })
    .from(core_cron)
    .where(
      and(eq(core_cron.module, "queue"), eq(core_cron.name, "process-queue")),
    )
    .limit(1);
  const hasAdapter = (c.get("core") as undefined | { hasCronAdapter?: boolean })
    ?.hasCronAdapter;
  if (!job) return hasAdapter === true;
  if (job.lastRun === null && hasAdapter === true) return true;

  return !isCronJobOverdue(job, now);
};

/**
 * The zone a member's composer starts in: their own setting, else their
 * language's zone, else UTC - the same fallback digests use.
 */
export const contentMemberScheduleTimeZone = async (
  c: Context,
  user: { language?: null | string; timeZone?: null | string },
): Promise<string> => {
  const own = user.timeZone
    ? canonicalContentScheduleTimeZone(user.timeZone)
    : null;
  if (own) return own;
  if (user.language) {
    const [language] = await c
      .get("db")
      .select({ timezone: core_languages.timezone })
      .from(core_languages)
      .where(eq(core_languages.code, user.language))
      .limit(1);
    const zone = language
      ? canonicalContentScheduleTimeZone(language.timezone)
      : null;
    if (zone) return zone;
  }

  return "UTC";
};

/** Records one member has waiting: booked, held, or with a moderator. */
export const countActiveContentMemberSchedules = async (
  db: ContentDatabase,
  ownerId: number,
): Promise<number> => {
  const [[booked], [awaiting]] = await Promise.all([
    db
      .select({ value: count() })
      .from(core_content_schedules)
      .where(
        and(
          eq(core_content_schedules.ownerId, ownerId),
          eq(core_content_schedules.origin, "member"),
          inArray(core_content_schedules.status, ["pending", "held"]),
        ),
      ),
    db
      .select({ value: count() })
      .from(core_content_submissions)
      .where(
        and(
          eq(core_content_submissions.authorId, ownerId),
          eq(core_content_submissions.status, "pending"),
          isNotNull(core_content_submissions.requestedPublishAt),
        ),
      ),
  ]);

  return (booked?.value ?? 0) + (awaiting?.value ?? 0);
};

export interface ContentMemberScheduleEligibility {
  allowed: boolean;
  /** Why not: the type does not opt in, no role allows it, or nothing runs schedules. */
  reason: "grant" | "runner" | "unsupported" | null;
}

/** Whether `userId` may schedule a new record of `definition` right now. */
export const contentMemberScheduleEligibility = async (
  c: Context,
  {
    definition,
    now = new Date(),
    userId,
  }: { definition: AnyContentTypeDefinition; now?: Date; userId: number },
): Promise<ContentMemberScheduleEligibility> => {
  if (!definition.publicWrite.create.scheduling.enabled) {
    return { allowed: false, reason: "unsupported" };
  }
  const grant = await resolveContentMemberScheduleGrant(
    c.get("db"),
    userId,
    now,
  );
  if (!grant.allowed) return { allowed: false, reason: "grant" };
  if (!(await contentSchedulerRunnerUsable(c, now))) {
    return { allowed: false, reason: "runner" };
  }

  return { allowed: true, reason: null };
};

/**
 * Validates a member's publish request for a record of `definition`: a valid
 * instant and zone, inside the lead-time bounds, a role that allows it, a
 * working scheduler and room in the member's quota. Throws
 * {@link ContentMemberScheduleError}; returns the parsed instant and zone.
 */
export const prepareContentMemberSchedule = async (
  c: Context,
  {
    definition,
    newIntent = true,
    now = new Date(),
    request,
    userId,
  }: {
    definition: AnyContentTypeDefinition;
    /** `false` for a reschedule of a request that already counts. */
    newIntent?: boolean;
    now?: Date;
    request: ContentMemberScheduleRequest;
    userId: number;
  },
): Promise<{ publishAt: Date; timeZone: string }> => {
  const publishAt = parseContentMemberScheduleInstant(request.publishAt);
  if (!publishAt) {
    return refuse(
      CONTENT_MEMBER_SCHEDULE_CODES.invalidTime,
      "publishAt must be an ISO 8601 date-time with Z or an offset.",
    );
  }
  const timeZone = canonicalContentScheduleTimeZone(request.timeZone);
  if (!timeZone) {
    return refuse(
      CONTENT_MEMBER_SCHEDULE_CODES.invalidTimeZone,
      "timeZone is not a known IANA time zone.",
    );
  }
  const timing = contentMemberScheduleTimingError({ now, publishAt });
  if (timing) {
    return refuse(
      timing,
      timing === CONTENT_MEMBER_SCHEDULE_CODES.tooLate
        ? `A record can be scheduled at most ${CONTENT_MEMBER_SCHEDULE_LIMITS.maxLeadDays} days ahead.`
        : `Pick a time at least ${CONTENT_MEMBER_SCHEDULE_LIMITS.minLeadMinutes} minutes from now.`,
    );
  }

  const eligibility = await contentMemberScheduleEligibility(c, {
    definition,
    now,
    userId,
  });
  if (eligibility.reason === "runner") {
    return refuse(
      CONTENT_MEMBER_SCHEDULE_CODES.runnerUnavailable,
      "Scheduled publishing is not running on this site right now.",
    );
  }
  if (!eligibility.allowed) {
    return refuse(
      CONTENT_MEMBER_SCHEDULE_CODES.notAllowed,
      "You cannot schedule this.",
    );
  }

  if (
    newIntent &&
    (await countActiveContentMemberSchedules(c.get("db"), userId)) >=
      CONTENT_MEMBER_SCHEDULE_LIMITS.maxActivePerMember
  ) {
    return refuse(
      CONTENT_MEMBER_SCHEDULE_CODES.quota,
      `You already have ${CONTENT_MEMBER_SCHEDULE_LIMITS.maxActivePerMember} scheduled items waiting.`,
    );
  }

  return { publishAt, timeZone };
};

// ---------------------------------------------------------------------------
// The intent
// ---------------------------------------------------------------------------

const itemScope = (definition: AnyContentTypeDefinition, itemId: ContentId) =>
  and(
    eq(core_content_schedules.contentTypeId, definition.id),
    eq(core_content_schedules.itemId, contentIdKey(itemId)),
    eq(core_content_schedules.action, "publish"),
  );

/** The record's member schedule row - one per record, reused on every change. */
export const findContentMemberScheduleRow = async (
  db: ContentDatabase,
  definition: AnyContentTypeDefinition,
  itemId: ContentId,
  { lock = false }: { lock?: boolean } = {},
): Promise<ContentScheduleRow | null> => {
  const query = db
    .select()
    .from(core_content_schedules)
    .where(
      and(
        itemScope(definition, itemId),
        eq(core_content_schedules.origin, "member"),
      ),
    )
    .orderBy(desc(core_content_schedules.id))
    .limit(1);
  const [row] = lock ? await query.for("update") : await query;

  return row ?? null;
};

/** The record's pending submission that carries a requested publication time. */
export const findRequestedContentSubmission = async (
  db: ContentDatabase,
  definition: AnyContentTypeDefinition,
  itemId: ContentId,
  { lock = false }: { lock?: boolean } = {},
): Promise<ContentSubmissionRow | null> => {
  const query = db
    .select()
    .from(core_content_submissions)
    .where(
      and(
        eq(core_content_submissions.contentTypeId, definition.id),
        eq(core_content_submissions.itemId, contentIdKey(itemId)),
        eq(core_content_submissions.status, "pending"),
        isNotNull(core_content_submissions.requestedPublishAt),
      ),
    )
    .limit(1);
  const [row] = lock ? await query.for("update") : await query;

  return row ?? null;
};

export interface BookContentMemberScheduleInput {
  containerId: null | number;
  definition: AnyContentTypeDefinition;
  /** Store it `held` with this reason instead of booking a run. */
  hold?: ContentMemberScheduleHoldReason | null;
  itemId: ContentId;
  /** The draft version this schedule may publish. */
  itemVersion: number;
  ownerId: number;
  pluginId: string;
  publishAt: Date;
  submissionId?: null | number;
  timeZone: null | string;
}

/**
 * Books (or re-books) a record's member schedule inside `tx`: one row per
 * record, whose `generation` moves on every change so a task queued for an
 * earlier plan finds a mismatch and does nothing. Any other pending publish of
 * the record is cancelled first. The queue task is dispatched in the same
 * transaction, so a booked row always has its run.
 */
export const bookContentMemberSchedule = async (
  c: Context,
  tx: ContentDatabase,
  input: BookContentMemberScheduleInput,
): Promise<ContentScheduleRow> => {
  const { definition, hold = null, itemId, pluginId } = input;
  const existing = await findContentMemberScheduleRow(tx, definition, itemId, {
    lock: true,
  });

  await tx
    .update(core_content_schedules)
    .set({ status: "cancelled" })
    .where(
      and(
        itemScope(definition, itemId),
        inArray(core_content_schedules.status, ["pending", "held"]),
        existing ? ne(core_content_schedules.id, existing.id) : undefined,
      ),
    );

  const values = {
    completedAt: null,
    containerId: input.containerId,
    createdBy: input.ownerId,
    heldAt: hold ? new Date() : null,
    holdReason: hold,
    itemVersion: input.itemVersion,
    lastError: null,
    ownerId: input.ownerId,
    scheduledFor: input.publishAt,
    status: hold ? ("held" as const) : ("pending" as const),
    submissionId: input.submissionId ?? null,
    timeZone: input.timeZone,
  };

  const [row] = existing
    ? await tx
        .update(core_content_schedules)
        .set({ ...values, generation: existing.generation + 1 })
        .where(eq(core_content_schedules.id, existing.id))
        .returning()
    : await tx
        .insert(core_content_schedules)
        .values({
          ...values,
          action: "publish",
          contentTypeId: definition.id,
          generation: 1,
          itemId: contentIdKey(itemId),
          origin: "member",
          pluginId,
        })
        .returning();

  if (!hold) {
    await c
      .get("queue")
      .dispatch(
        contentScheduleQueueTask,
        { generation: row.generation, scheduleId: row.id },
        { availableAt: input.publishAt, tx },
      );
  }

  await recordContentAudit(c, tx, {
    action: "scheduled",
    actor: resolveContentActor(c),
    definition,
    itemId,
    metadata: {
      origin: "member",
      ownerId: input.ownerId,
      scheduleAction: "publish",
      scheduledFor: input.publishAt,
      scheduleId: row.id,
      ...(input.timeZone ? { timeZone: input.timeZone } : {}),
      ...(hold ? { holdReason: hold } : {}),
      ...(input.submissionId ? { submissionId: input.submissionId } : {}),
    },
    pluginId,
  });

  return row;
};

/**
 * Makes a member schedule inert: `cancelled`, with its generation moved on so
 * a task already queued for it is a no-op. `null` when nothing was active.
 */
export const cancelContentMemberScheduleRow = async (
  c: Context,
  tx: ContentDatabase,
  {
    definition,
    itemId,
    pluginId,
  }: {
    definition: AnyContentTypeDefinition;
    itemId: ContentId;
    pluginId: string;
  },
): Promise<ContentScheduleRow | null> => {
  const row = await findContentMemberScheduleRow(tx, definition, itemId, {
    lock: true,
  });
  if (!row || (row.status !== "pending" && row.status !== "held")) return null;

  const [cancelled] = await tx
    .update(core_content_schedules)
    .set({
      generation: row.generation + 1,
      holdReason: null,
      status: "cancelled",
    })
    .where(eq(core_content_schedules.id, row.id))
    .returning();

  await recordContentAudit(c, tx, {
    action: "schedule_cancelled",
    actor: resolveContentActor(c),
    definition,
    itemId,
    metadata: {
      origin: "member",
      scheduleAction: "publish",
      scheduledFor: row.scheduledFor,
      scheduleId: row.id,
    },
    pluginId,
  });

  return cancelled ?? null;
};

/** Withdraws a pending submission's requested time with the submission itself. */
export const withdrawRequestedContentSubmission = async (
  c: Context,
  tx: ContentDatabase,
  submission: ContentSubmissionRow,
): Promise<void> => {
  const [decided] = await tx
    .update(core_content_submissions)
    .set({ decidedAt: new Date(), status: "cancelled" })
    .where(
      and(
        eq(core_content_submissions.id, submission.id),
        eq(core_content_submissions.status, "pending"),
      ),
    )
    .returning();
  if (decided) await recordContentApprovalResolved(c, tx, decided);
};

export interface ContentMemberScheduleHeld {
  event: {
    contentId: string;
    contentTypeId: string;
    ownerId: number;
    pluginId: string;
    reason: ContentMemberScheduleHoldReason;
    scheduledFor: string;
    scheduleId: number;
  };
}

/**
 * Puts a member schedule on hold inside `tx` and tells its author privately,
 * in the same transaction. Returns the event to emit once it commits.
 */
export const holdContentMemberSchedule = async (
  c: Context,
  tx: ContentDatabase,
  {
    definition,
    reason,
    row,
    title,
  }: {
    definition: AnyContentTypeDefinition;
    reason: ContentMemberScheduleHoldReason;
    row: Pick<
      ContentScheduleRow,
      "generation" | "id" | "itemId" | "ownerId" | "pluginId" | "scheduledFor"
    >;
    title: null | string;
  },
): Promise<ContentMemberScheduleHeld | null> => {
  await tx
    .update(core_content_schedules)
    .set({
      heldAt: new Date(),
      holdReason: reason,
      lastError: null,
      status: "held",
    })
    .where(eq(core_content_schedules.id, row.id));

  if (row.ownerId === null) return null;

  await c.get("notifications").publish({
    actorId: null,
    data: {
      contentTypeId: definition.id,
      itemId: row.itemId,
      path: definition.publicWrite.create.scheduling.path,
      reason,
      title,
    },
    idempotencyKey: `content-schedule-held:${row.id}:${row.generation}`,
    recipients: [row.ownerId],
    tx,
    type: contentScheduleHeldNotification,
  });

  return {
    event: {
      contentId: row.itemId,
      contentTypeId: definition.id,
      ownerId: row.ownerId,
      pluginId: row.pluginId,
      reason,
      scheduledFor: row.scheduledFor.toISOString(),
      scheduleId: row.id,
    },
  };
};

/** Emits what {@link holdContentMemberSchedule} returned, after the commit. */
export const emitContentMemberScheduleHeld = async (
  c: Context,
  held: ContentMemberScheduleHeld | null,
): Promise<void> => {
  if (!held) return;
  await c.get("events").emit(contentMemberScheduleHeldEvent, held.event);
};

// ---------------------------------------------------------------------------
// What the author sees
// ---------------------------------------------------------------------------

const stateOfSchedule = (
  row: ContentScheduleRow,
): ContentMemberScheduleState | null => {
  if (row.status === "completed") return null;

  return {
    holdReason:
      row.status === "held"
        ? ((row.holdReason as ContentMemberScheduleHoldReason | null) ??
          "changed")
        : null,
    publishAt: row.scheduledFor,
    status:
      row.status === "pending"
        ? "scheduled"
        : row.status === "held"
          ? "held"
          : "cancelled",
    timeZone: row.timeZone,
  };
};

/**
 * The author-facing state of each record's publish request: waiting for a
 * moderator (a pending submission with a requested time) wins over the
 * schedule row, which a fresh review cancels anyway.
 */
export const loadContentMemberScheduleStates = async (
  db: ContentDatabase,
  definition: AnyContentTypeDefinition,
  itemIds: readonly ContentId[],
): Promise<Map<string, ContentMemberScheduleState>> => {
  const states = new Map<string, ContentMemberScheduleState>();
  if (!definition.publicWrite.create.scheduling.enabled || itemIds.length === 0)
    return states;
  const keys = [...new Set(itemIds.map(id => contentIdKey(id)))];

  const [schedules, submissions] = await Promise.all([
    db
      .select()
      .from(core_content_schedules)
      .where(
        and(
          eq(core_content_schedules.contentTypeId, definition.id),
          inArray(core_content_schedules.itemId, keys),
          eq(core_content_schedules.origin, "member"),
          eq(core_content_schedules.action, "publish"),
        ),
      )
      .orderBy(desc(core_content_schedules.id)),
    db
      .select({
        itemId: core_content_submissions.itemId,
        requestedPublishAt: core_content_submissions.requestedPublishAt,
        requestedTimeZone: core_content_submissions.requestedTimeZone,
      })
      .from(core_content_submissions)
      .where(
        and(
          eq(core_content_submissions.contentTypeId, definition.id),
          inArray(core_content_submissions.itemId, keys),
          eq(core_content_submissions.status, "pending"),
          isNotNull(core_content_submissions.requestedPublishAt),
        ),
      ),
  ]);

  for (const row of schedules) {
    if (states.has(row.itemId)) continue;
    const state = stateOfSchedule(row);
    if (state) states.set(row.itemId, state);
  }
  for (const row of submissions) {
    if (!row.requestedPublishAt) continue;
    states.set(row.itemId, {
      holdReason: null,
      publishAt: row.requestedPublishAt,
      status: "awaiting_approval",
      timeZone: row.requestedTimeZone,
    });
  }

  return states;
};

/** One entry of a member's private list of scheduled records. */
export interface ContentMemberScheduleListItem {
  container: null | { id: number; name: string; slug: string };
  contentTypeId: string;
  itemId: string;
  pluginId: string;
  schedule: ContentMemberScheduleState;
  title: null | string;
}

/** How many withdrawn requests the list keeps showing, newest first. */
const CANCELLED_LIST_LIMIT = 20;

/**
 * Every publish request of `ownerId`'s - booked, held, waiting for review and
 * the most recent withdrawn ones - of the content types `models` names.
 * Bounded by the member quota plus {@link CANCELLED_LIST_LIMIT}.
 */
export const listContentMemberSchedules = async (
  c: Context,
  {
    loadContainers,
    models,
    ownerId,
  }: {
    loadContainers: (
      ids: readonly (null | number)[],
    ) => Promise<Map<number, { id: number; name: string; slug: string }>>;
    models: readonly { model: AnyContentModel; pluginId: string }[];
    ownerId: number;
  },
): Promise<ContentMemberScheduleListItem[]> => {
  const db = c.get("db");
  const scheduled = models.filter(
    ({ model }) =>
      contentDefinitionOf(model).publicWrite.create.scheduling.enabled,
  );
  if (scheduled.length === 0) return [];
  const typeIds = scheduled.map(({ model }) => contentDefinitionOf(model).id);

  const [active, cancelled, submissions] = await Promise.all([
    db
      .select()
      .from(core_content_schedules)
      .where(
        and(
          eq(core_content_schedules.ownerId, ownerId),
          eq(core_content_schedules.origin, "member"),
          inArray(core_content_schedules.contentTypeId, typeIds),
          inArray(core_content_schedules.status, ["pending", "held"]),
        ),
      ),
    db
      .select()
      .from(core_content_schedules)
      .where(
        and(
          eq(core_content_schedules.ownerId, ownerId),
          eq(core_content_schedules.origin, "member"),
          inArray(core_content_schedules.contentTypeId, typeIds),
          eq(core_content_schedules.status, "cancelled"),
        ),
      )
      .orderBy(desc(core_content_schedules.updatedAt))
      .limit(CANCELLED_LIST_LIMIT),
    db
      .select()
      .from(core_content_submissions)
      .where(
        and(
          eq(core_content_submissions.authorId, ownerId),
          inArray(core_content_submissions.contentTypeId, typeIds),
          eq(core_content_submissions.status, "pending"),
          isNotNull(core_content_submissions.requestedPublishAt),
        ),
      ),
  ]);

  const entries = new Map<
    string,
    { contentTypeId: string; itemId: string; state: ContentMemberScheduleState }
  >();
  const key = (contentTypeId: string, itemId: string) =>
    `${contentTypeId}:${itemId}`;
  for (const row of [...active, ...cancelled]) {
    const state = stateOfSchedule(row);
    const id = key(row.contentTypeId, row.itemId);
    if (!state || entries.has(id)) continue;
    entries.set(id, {
      contentTypeId: row.contentTypeId,
      itemId: row.itemId,
      state,
    });
  }
  for (const row of submissions) {
    if (!row.requestedPublishAt) continue;
    entries.set(key(row.contentTypeId, row.itemId), {
      contentTypeId: row.contentTypeId,
      itemId: row.itemId,
      state: {
        holdReason: null,
        publishAt: row.requestedPublishAt,
        status: "awaiting_approval",
        timeZone: row.requestedTimeZone,
      },
    });
  }

  // One read per content type for the titles, containers and the draft check:
  // a record that went live, was deleted or changed owner drops off the list.
  const records = new Map<
    string,
    { containerId: null | number; title: null | string }
  >();
  for (const { model } of scheduled) {
    const definition = contentDefinitionOf(model);
    const ids = [...entries.values()]
      .filter(entry => entry.contentTypeId === definition.id)
      .map(entry => entry.itemId);
    if (ids.length === 0) continue;

    const columns = model.columns as Record<string, PgColumn>;
    const source = contentContainerSourceOf(definition);
    const titleField = definition.admin.titleField;
    const ownerField = definition.publicWrite.ownerField;
    const rows: Record<string, unknown>[] = await db
      .select({
        id: columns.id,
        status: columns.status,
        ...(titleField && columns[titleField]
          ? { [titleField]: columns[titleField] }
          : {}),
        ...(source && columns[source.name]
          ? { [source.name]: columns[source.name] }
          : {}),
        ...(ownerField && columns[ownerField]
          ? { [ownerField]: columns[ownerField] }
          : {}),
        ...(columns.deletedAt ? { deletedAt: columns.deletedAt } : {}),
      })
      .from(model.table)
      .where(
        inArray(
          columns.id,
          definition.idStrategy === "serial" ? ids.map(Number) : ids,
        ),
      );
    for (const row of rows) {
      if (row.status === "published") continue;
      if (row.deletedAt !== null && row.deletedAt !== undefined) continue;
      if (ownerField && row[ownerField] !== ownerId) continue;
      const container = source ? row[source.name] : null;
      records.set(key(definition.id, contentIdKey(row.id as ContentId)), {
        containerId: typeof container === "number" ? container : null,
        title: contentSubmissionTitleOf(definition, row),
      });
    }
  }

  const containers = await loadContainers(
    [...records.values()].map(record => record.containerId),
  );
  const pluginOf = new Map(
    scheduled.map(({ model, pluginId }) => [
      contentDefinitionOf(model).id,
      pluginId,
    ]),
  );
  // What needs the author first (held), then everything still to come by
  // its time, then what they withdrew, newest first.
  const rank: Record<ContentMemberScheduleState["status"], number> = {
    awaiting_approval: 1,
    cancelled: 2,
    held: 0,
    scheduled: 1,
  };

  return [...entries.entries()]
    .flatMap(([id, entry]) => {
      const record = records.get(id);
      if (!record) return [];
      const container =
        record.containerId === null
          ? null
          : (containers.get(record.containerId) ?? null);

      return [
        {
          container: container
            ? { id: container.id, name: container.name, slug: container.slug }
            : null,
          contentTypeId: entry.contentTypeId,
          itemId: entry.itemId,
          pluginId: pluginOf.get(entry.contentTypeId) ?? "",
          schedule: entry.state,
          title: record.title,
        },
      ];
    })
    .sort(
      (a, b) =>
        rank[a.schedule.status] - rank[b.schedule.status] ||
        (a.schedule.status === "cancelled"
          ? b.schedule.publishAt.getTime() - a.schedule.publishAt.getTime()
          : a.schedule.publishAt.getTime() - b.schedule.publishAt.getTime()),
    );
};

// ---------------------------------------------------------------------------
// At its time
// ---------------------------------------------------------------------------

export interface ContentMemberSchedulePublishCheck {
  containerId: null | number;
  itemVersion: null | number;
  ownerId: null | number;
  submissionId: null | number;
}

/**
 * Re-decides, inside the executing transaction, whether a member's scheduled
 * record may go live now - as its author, from the database, never from what
 * was true when it was booked. `null` when it may (or when the record is
 * already public or gone, which the publish itself settles); otherwise the
 * author-safe reason to hold it.
 *
 * Checks, in order: the account exists and is not suspended; one of its
 * effective roles (expired temporary grants left out) still allows
 * scheduling; the record is still the author's draft, not hidden or trashed,
 * at the version that was booked or approved, in the same container; the
 * author may still post there; no review is open; the container's publish
 * policy does not now ask for an approval this schedule never had; and the
 * word filter would still let it through.
 */
export const checkContentMemberSchedulePublish = async (
  c: Context,
  tx: ContentDatabase,
  {
    claimed,
    itemId,
    model,
    now = new Date(),
    pluginId,
  }: {
    claimed: ContentMemberSchedulePublishCheck;
    itemId: ContentId;
    model: AnyContentModel;
    now?: Date;
    pluginId: string;
  },
): Promise<{
  reason: ContentMemberScheduleHoldReason | null;
  title: null | string;
}> => {
  const definition = contentDefinitionOf(model);
  const columns = model.columns as Record<string, PgColumn>;
  const ownerField = definition.publicWrite.ownerField;
  const source = contentContainerSourceOf(definition);
  const textFields = definition.publicWrite.create.fields.filter(name => {
    const kind = definition.fields[name]?.kind;

    return kind === "text" || kind === "textarea" || kind === "richText";
  });

  const [row]: Record<string, unknown>[] = await tx
    .select({
      createdAt: columns.createdAt,
      id: columns.id,
      publishedAt: columns.publishedAt,
      status: columns.status,
      ...(columns.version ? { version: columns.version } : {}),
      ...(columns.hiddenAt ? { hiddenAt: columns.hiddenAt } : {}),
      ...(columns.deletedAt ? { deletedAt: columns.deletedAt } : {}),
      ...(ownerField && columns[ownerField]
        ? { [ownerField]: columns[ownerField] }
        : {}),
      ...(source && columns[source.name]
        ? { [source.name]: columns[source.name] }
        : {}),
      ...Object.fromEntries(
        textFields
          .filter(name => columns[name])
          .map(name => [name, columns[name]]),
      ),
    })
    .from(model.table)
    .where(eq(columns.id, itemId))
    .limit(1)
    .for("update");

  if (!row) return { reason: null, title: null };
  const title = contentSubmissionTitleOf(definition, row);
  const hold = (reason: ContentMemberScheduleHoldReason) => ({ reason, title });
  if (row.status === "published") return { reason: null, title };

  const { ownerId } = claimed;
  if (ownerId === null) return hold("account_unavailable");
  const grant = await resolveContentMemberScheduleGrant(tx, ownerId, now);
  if (!grant.user) return hold("account_unavailable");
  if (await findActiveSuspension(c, ownerId, now)) {
    return hold("account_unavailable");
  }
  if (!grant.allowed) return hold("grant_revoked");

  if (
    (row.deletedAt !== null && row.deletedAt !== undefined) ||
    (row.hiddenAt !== null && row.hiddenAt !== undefined)
  ) {
    return hold("not_draft");
  }
  if (ownerField && row[ownerField] !== ownerId) return hold("access_lost");
  if (
    claimed.itemVersion !== null &&
    typeof row.version === "number" &&
    row.version !== claimed.itemVersion
  ) {
    return hold("changed");
  }

  const container = await resolveContentRowContainer(c, tx, definition, row);
  if ((container?.container.id ?? null) !== claimed.containerId) {
    return hold("moved");
  }

  const actor = {
    kind: "member" as const,
    roleIds: grant.roleIds,
    system: false,
    userId: ownerId,
  };
  const scopes = (await contentRecordAccessScopes(c, model, [itemId])).get(
    contentIdKey(itemId),
  );
  if (!scopes) return hold("access_lost");
  if (scopes.length > 0) {
    const decision = await decideContentAccessForScopes(c, {
      action:
        contentAccessSourceOf(c, model)?.kind === "parent" ? "comment" : "read",
      actor,
      scopes,
    });
    if (!decision.allowed) return hold("access_lost");
  }

  const [openReview] = await tx
    .select({ id: core_content_submissions.id })
    .from(core_content_submissions)
    .where(
      and(
        eq(core_content_submissions.contentTypeId, definition.id),
        eq(core_content_submissions.itemId, contentIdKey(itemId)),
        eq(core_content_submissions.status, "pending"),
      ),
    )
    .limit(1);
  if (openReview) return hold("review_required");

  const policy = effectiveContentPolicy(definition, container);
  if (policy) {
    const staff = await resolveStaffPermissions(c, {
      type: "moderator",
      user: grant.user,
    });
    const may = (permission: string) =>
      hasContentModeratorPermission(staff, {
        container,
        definition,
        permission,
        pluginId,
      });
    if (
      policy.policy.create === "moderators" &&
      !may(CONTENT_PERMISSIONS.edit)
    ) {
      return hold("access_lost");
    }
    if (
      policy.policy.publish === "approve" &&
      claimed.submissionId === null &&
      !may(CONTENT_PERMISSIONS.approve)
    ) {
      return hold("review_required");
    }
  }

  // The word filter reads the signed-in member; here that is the author, for
  // this check only.
  const author = await getUserById({ c, id: ownerId });
  if (author) {
    const previous = c.get("user");
    c.set("user", { ...author, roleId: grant.user.roleId });
    try {
      const outcome = await runContentFilters(c, {
        definition,
        values: Object.fromEntries(textFields.map(name => [name, row[name]])),
      });
      if (
        outcome.action === "reject" ||
        (outcome.action === "moderate" && claimed.submissionId === null)
      ) {
        return hold("review_required");
      }
    } finally {
      c.set("user", previous);
    }
  }

  return { reason: null, title };
};
