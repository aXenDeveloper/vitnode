import type { PgColumn } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { ContentId } from "@/content/ids";
import type { ContentMemberScheduleCode } from "@/content/member-schedules";
import type { ContentDatabase } from "@/content/server/service";

import { buildRoute } from "@/builders";
import { decideContentAccessForScopes } from "@/content/access/server/decide";
import { CONTENT_ACCESS_PRIVATE_HEADERS } from "@/content/access/server/http";
import {
  contentAccessSourceOf,
  contentRecordAccessScopes,
} from "@/content/access/server/source";
import { loadContentContainerLabels } from "@/content/approvals/server/queue";
import {
  emitContentApprovalSubmitted,
  openContentSubmission,
} from "@/content/approvals/server/submissions";
import { CONTENT_ID_KEY_LENGTH } from "@/content/const";
import { contentContainerSourceOf } from "@/content/containers/association";
import { resolveContentRowContainer } from "@/content/containers/server/policy";
import { ContentPublicWriteDenied } from "@/content/errors";
import { contentIdKey, parseContentId } from "@/content/ids";
import {
  CONTENT_MEMBER_SCHEDULE_CODES,
  CONTENT_MEMBER_SCHEDULE_HOLD_REASONS,
  CONTENT_MEMBER_SCHEDULE_LIMITS,
  zodContentMemberScheduleRequest,
  zodContentMemberScheduleState,
} from "@/content/member-schedules";
import { emitContentEvent } from "@/content/server/emit";
import {
  bookContentMemberSchedule,
  cancelContentMemberScheduleRow,
  contentMemberScheduleEligibility,
  ContentMemberScheduleError,
  contentMemberScheduleTimeZone,
  countActiveContentMemberSchedules,
  findContentMemberScheduleRow,
  findRequestedContentSubmission,
  listContentMemberSchedules,
  loadContentMemberScheduleStates,
  prepareContentMemberSchedule,
  withdrawRequestedContentSubmission,
} from "@/content/server/member-schedules";
import { contentDefinitionOf, findContentModel } from "@/content/server/model";
import { resolveContentPublicationPolicy } from "@/content/server/public-write-service";
import { core_content_schedules } from "@/database/content";
import { core_content_submissions } from "@/database/content-submissions";
import { contentScheduleQueueTask } from "@/modules/content/tasks/content-schedule.task";

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

const zodRefusal = z.object({
  code: z.enum(
    Object.values(CONTENT_MEMBER_SCHEDULE_CODES) as [
      ContentMemberScheduleCode,
      ...ContentMemberScheduleCode[],
    ],
  ),
  /** Why a publish-now attempt was held again, when it was. */
  holdReason: z.enum(CONTENT_MEMBER_SCHEDULE_HOLD_REASONS).nullable(),
  message: z.string(),
});

const refusal = (description: string) => json(zodRefusal, description);

const refuse = (
  code: ContentMemberScheduleCode,
  message: string,
  holdReason: null | string = null,
): never => {
  const status = new ContentMemberScheduleError(code, message).status;
  throw new HTTPException(status, {
    res: Response.json({ code, holdReason, message }, { status }),
  });
};

const zodContentTypeId = z.string().trim().min(1).max(100);

const itemParams = z.object({
  contentTypeId: zodContentTypeId.openapi({ example: "forum.topic" }),
  itemId: z
    .string()
    .trim()
    .min(1)
    .max(CONTENT_ID_KEY_LENGTH)
    .openapi({ example: "42" }),
});

const requireUser = (c: Context) => {
  const user = c.get("user");
  if (!user) throw new HTTPException(401, { message: "Unauthorized" });

  return user;
};

/** The registered content type, if it lets members schedule. */
const schedulingModelOf = (c: Context, contentTypeId: string) => {
  const entry = findContentModel(
    c.get("core")?.contentModels ?? [],
    contentTypeId,
  );
  if (!entry) return null;
  const definition = contentDefinitionOf(entry.model);

  return definition.publicWrite.create.scheduling.enabled &&
    definition.editorial.enabled
    ? { ...entry, definition }
    : null;
};

const notFound = (): never =>
  refuse(
    CONTENT_MEMBER_SCHEDULE_CODES.notFound,
    "There is no scheduled item of yours here.",
  );

/** Maps a service-level refusal to the same response shape. */
const rethrow = (error: unknown): never => {
  if (error instanceof ContentMemberScheduleError) {
    return refuse(error.code, error.message);
  }
  if (error instanceof ContentPublicWriteDenied) {
    return refuse(CONTENT_MEMBER_SCHEDULE_CODES.notAllowed, error.message);
  }
  throw error;
};

const resolveItem = (c: Context) => {
  const { contentTypeId, itemId: raw } = c.req.valid("param" as never) as {
    contentTypeId: string;
    itemId: string;
  };
  const entry = schedulingModelOf(c, contentTypeId);
  const itemId = entry
    ? parseContentId(entry.definition.idStrategy, raw)
    : null;
  if (!entry || itemId === null) return notFound();

  return { ...entry, itemId };
};

/**
 * The member's own draft, locked: anything else - someone else's record, a
 * trashed one, one that does not exist - is the same 404. An already public
 * record is a 409: publication won the race.
 */
const lockOwnedDraft = async (
  tx: ContentDatabase,
  {
    entry,
    itemId,
    userId,
  }: {
    entry: NonNullable<ReturnType<typeof schedulingModelOf>>;
    itemId: ContentId;
    userId: number;
  },
): Promise<Record<string, unknown>> => {
  const { definition, model } = entry;
  const columns = model.columns as Record<string, PgColumn>;
  const ownerField = definition.publicWrite.ownerField;
  const source = contentContainerSourceOf(definition);
  if (!ownerField || !columns[ownerField]) return notFound();

  const [row]: Record<string, unknown>[] = await tx
    .select({
      createdAt: columns.createdAt,
      id: columns.id,
      owner: columns[ownerField],
      publishedAt: columns.publishedAt,
      status: columns.status,
      updatedAt: columns.updatedAt,
      version: columns.version,
      ...(columns.deletedAt ? { deletedAt: columns.deletedAt } : {}),
      ...(columns.hiddenAt ? { hiddenAt: columns.hiddenAt } : {}),
      ...(source && columns[source.name]
        ? { [source.name]: columns[source.name] }
        : {}),
    })
    .from(model.table)
    .where(eq(columns.id, itemId))
    .limit(1)
    .for("update");

  if (
    !row ||
    row.owner !== userId ||
    (row.deletedAt !== null && row.deletedAt !== undefined)
  ) {
    return notFound();
  }
  if (row.status === "published") {
    return refuse(
      CONTENT_MEMBER_SCHEDULE_CODES.conflict,
      "It is already published.",
    );
  }

  return row;
};

const stateResponse = z.object({
  schedule: zodContentMemberScheduleState.nullable(),
});

export const memberScheduleEligibilityRoute = buildRoute({
  route: {
    method: "get",
    path: "/member-schedules/eligibility",
    description:
      "Whether the signed-in member may schedule a new record of a content type, the time zone their composer starts in, and the limits",
    request: { query: z.object({ contentTypeId: zodContentTypeId }) },
    responses: {
      200: json(
        z.object({
          active: z.number().int().nonnegative(),
          allowed: z.boolean(),
          limits: z.object({
            maxActivePerMember: z.number().int(),
            maxLeadDays: z.number().int(),
            minLeadMinutes: z.number().int(),
          }),
          /** The server clock, so the composer validates against it. */
          now: z.iso.datetime(),
          reason: z.enum(["grant", "runner", "unsupported"]).nullable(),
          timeZone: z.string(),
        }),
        "The member's scheduling eligibility",
      ),
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireUser(c);
    const { contentTypeId } = c.req.valid("query");
    const entry = findContentModel(
      c.get("core")?.contentModels ?? [],
      contentTypeId,
    );
    const now = new Date();
    const eligibility = entry
      ? await contentMemberScheduleEligibility(c, {
          definition: contentDefinitionOf(entry.model),
          now,
          userId: user.id,
        })
      : { allowed: false, reason: "unsupported" as const };

    return c.json(
      {
        active: eligibility.allowed
          ? await countActiveContentMemberSchedules(c.get("db"), user.id)
          : 0,
        allowed: eligibility.allowed,
        limits: { ...CONTENT_MEMBER_SCHEDULE_LIMITS },
        now: now.toISOString(),
        reason: eligibility.reason,
        timeZone: await contentMemberScheduleTimeZone(c, user),
      },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});

export const memberSchedulesListRoute = buildRoute({
  route: {
    method: "get",
    path: "/member-schedules",
    description:
      "The signed-in member's own scheduled records: booked, waiting for approval, held and recently withdrawn. Private to them",
    request: {
      query: z.object({ pluginId: z.string().trim().max(255).optional() }),
    },
    responses: {
      200: json(
        z.object({
          items: z.array(
            z.object({
              container: z
                .object({ id: z.number(), name: z.string(), slug: z.string() })
                .nullable(),
              contentTypeId: z.string(),
              itemId: z.string(),
              pluginId: z.string(),
              schedule: zodContentMemberScheduleState,
              title: z.string().nullable(),
            }),
          ),
        }),
        "The member's scheduled records",
      ),
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireUser(c);
    const { pluginId } = c.req.valid("query");
    const models = (c.get("core")?.contentModels ?? []).filter(
      entry => pluginId === undefined || entry.pluginId === pluginId,
    );
    const items = await listContentMemberSchedules(c, {
      loadContainers: async ids => await loadContentContainerLabels(c, ids),
      models,
      ownerId: user.id,
    });

    return c.json({ items }, 200, CONTENT_ACCESS_PRIVATE_HEADERS);
  },
});

export const memberScheduleUpdateRoute = buildRoute({
  route: {
    method: "put",
    path: "/member-schedules/{contentTypeId}/{itemId}",
    description:
      "Pick a new time for your own scheduled record. When it needs a moderator's approval it goes (back) for review with the new time; nothing runs before that",
    request: {
      params: itemParams,
      body: {
        required: true,
        content: {
          "application/json": { schema: zodContentMemberScheduleRequest },
        },
      },
    },
    responses: {
      200: json(stateResponse, "The new state of the request"),
      400: refusal("Invalid, elapsed or out-of-range time, or unknown zone"),
      401: { description: "Not signed in" },
      403: refusal("Your roles no longer allow scheduling"),
      404: refusal("No scheduled record of yours here"),
      409: refusal("Already published, or the quota is full"),
      503: refusal("The scheduler is not running"),
    },
  },
  handler: async c => {
    const user = requireUser(c);
    const entry = resolveItem(c);
    const { definition, itemId, pluginId } = entry;
    const request = c.req.valid("json");
    const db = c.get("db");

    const [intent, requestedSubmission] = await Promise.all([
      findContentMemberScheduleRow(db, definition, itemId),
      findRequestedContentSubmission(db, definition, itemId),
    ]);
    if (!intent && !requestedSubmission) return notFound();
    const counted =
      requestedSubmission !== null ||
      intent?.status === "pending" ||
      intent?.status === "held";

    const prepared = await prepareContentMemberSchedule(c, {
      definition,
      newIntent: !counted,
      request,
      userId: user.id,
    }).catch(rethrow);

    const result = await db
      .transaction(async tx => {
        const row = await lockOwnedDraft(tx, {
          entry,
          itemId,
          userId: user.id,
        });
        const submission = await findRequestedContentSubmission(
          tx,
          definition,
          itemId,
          { lock: true },
        );
        // Still with a moderator: only the requested time moves.
        if (submission) {
          await tx
            .update(core_content_submissions)
            .set({
              requestedPublishAt: prepared.publishAt,
              requestedTimeZone: prepared.timeZone,
            })
            .where(eq(core_content_submissions.id, submission.id));

          return { booked: null, opened: null };
        }

        const current = await findContentMemberScheduleRow(
          tx,
          definition,
          itemId,
          { lock: true },
        );
        if (!current) return notFound();

        // Decided again, now, as the author: where it is filed may have
        // started asking for review since it was first scheduled.
        const scopes = (
          await contentRecordAccessScopes(c, entry.model, [itemId])
        ).get(contentIdKey(itemId));
        if (scopes && scopes.length > 0) {
          const access = await decideContentAccessForScopes(c, {
            action:
              contentAccessSourceOf(c, entry.model)?.kind === "parent"
                ? "comment"
                : "read",
            scopes,
          });
          if (!access.allowed) {
            return refuse(
              CONTENT_MEMBER_SCHEDULE_CODES.notAllowed,
              "You can no longer post there.",
            );
          }
        }
        const container = await resolveContentRowContainer(
          c,
          tx,
          definition,
          row,
        );
        const decision = await resolveContentPublicationPolicy({
          actor: { type: "api", userId: user.id },
          c,
          container,
          definition,
          operation: "create",
          pluginId,
        });
        const version = row.version as number;
        const approvedHere =
          current.submissionId !== null && current.itemVersion === version;

        if (decision.approval && !approvedHere) {
          await cancelContentMemberScheduleRow(c, tx, {
            definition,
            itemId,
            pluginId,
          });
          const full = await entry.model.service(c).findById(itemId, { tx });
          const values = Object.fromEntries(
            definition.publicWrite.create.fields.map(name => [
              name,
              (full as null | Record<string, unknown>)?.[name] ?? null,
            ]),
          );
          const opened = await openContentSubmission(c, tx, {
            authorId: user.id,
            container,
            definition,
            itemId,
            kind: "create",
            pluginId,
            requestedPublishAt: prepared.publishAt,
            requestedTimeZone: prepared.timeZone,
            values,
          });

          return { booked: null, opened };
        }

        const booked = await bookContentMemberSchedule(c, tx, {
          containerId: container?.container.id ?? null,
          definition,
          itemId,
          itemVersion: version,
          ownerId: user.id,
          pluginId,
          publishAt: prepared.publishAt,
          submissionId: approvedHere ? current.submissionId : null,
          timeZone: prepared.timeZone,
        });

        return { booked, opened: null };
      })
      .catch(rethrow);

    if (result.opened) await emitContentApprovalSubmitted(c, result.opened);
    if (result.booked) {
      await emitContentEvent(
        c,
        definition,
        "scheduled",
        {
          action: "publish",
          actorUserId: user.id,
          contentId: itemId,
          origin: "member",
          scheduledFor: result.booked.scheduledFor,
          scheduleId: result.booked.id,
        } as never,
        { pluginId },
      );
    }

    const states = await loadContentMemberScheduleStates(db, definition, [
      itemId,
    ]);

    return c.json(
      { schedule: states.get(contentIdKey(itemId)) ?? null },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});

export const memberScheduleCancelRoute = buildRoute({
  route: {
    method: "delete",
    path: "/member-schedules/{contentTypeId}/{itemId}",
    description:
      "Withdraw your own publish request - booked, held or still waiting for approval. The record stays a private draft. Allowed even after losing the scheduling role",
    request: { params: itemParams },
    responses: {
      200: json(stateResponse, "The request is withdrawn"),
      401: { description: "Not signed in" },
      404: refusal("No active request of yours here"),
      409: refusal("It was already published"),
    },
  },
  handler: async c => {
    const user = requireUser(c);
    const entry = resolveItem(c);
    const { definition, itemId, pluginId } = entry;

    const cancelled = await c.get("db").transaction(async tx => {
      await lockOwnedDraft(tx, { entry, itemId, userId: user.id });
      const submission = await findRequestedContentSubmission(
        tx,
        definition,
        itemId,
        { lock: true },
      );
      if (submission) {
        await withdrawRequestedContentSubmission(c, tx, submission);

        return { scheduleId: null };
      }
      const row = await cancelContentMemberScheduleRow(c, tx, {
        definition,
        itemId,
        pluginId,
      });
      if (!row) return notFound();

      return { scheduleId: row.id };
    });

    if (cancelled.scheduleId !== null) {
      await emitContentEvent(
        c,
        definition,
        "schedule_cancelled",
        {
          action: "publish",
          actorUserId: user.id,
          contentId: itemId,
          origin: "member",
          scheduleId: cancelled.scheduleId,
        } as never,
        { pluginId },
      );
    }

    const states = await loadContentMemberScheduleStates(
      c.get("db"),
      definition,
      [itemId],
    );

    return c.json(
      { schedule: states.get(contentIdKey(itemId)) ?? null },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});

export const memberSchedulePublishNowRoute = buildRoute({
  route: {
    method: "post",
    path: "/member-schedules/{contentTypeId}/{itemId}/publish",
    description:
      "Publish your own held record now. It runs every check a scheduled publish runs, as you, at this moment; a check that fails holds it again and says why",
    request: { params: itemParams },
    responses: {
      200: json(z.object({ status: z.literal("published") }), "Published now"),
      401: { description: "Not signed in" },
      404: refusal("No held or booked record of yours here"),
      409: refusal(
        "Already published, waiting for approval, or held again (`holdReason`)",
      ),
    },
  },
  handler: async c => {
    const user = requireUser(c);
    const entry = resolveItem(c);
    const { definition, itemId } = entry;

    const claim = await c.get("db").transaction(async tx => {
      await lockOwnedDraft(tx, { entry, itemId, userId: user.id });
      if (await findRequestedContentSubmission(tx, definition, itemId)) {
        return refuse(
          CONTENT_MEMBER_SCHEDULE_CODES.conflict,
          "It is still waiting for a moderator.",
        );
      }
      const row = await findContentMemberScheduleRow(tx, definition, itemId, {
        lock: true,
      });
      if (!row || (row.status !== "held" && row.status !== "pending")) {
        return notFound();
      }

      const generation = row.generation + 1;
      await tx
        .update(core_content_schedules)
        .set({
          generation,
          holdReason: null,
          scheduledFor: new Date(),
          status: "pending",
        })
        .where(eq(core_content_schedules.id, row.id));
      // The queue's copy of the run, in case this request dies after the
      // commit: whichever claims it first publishes, the other finds it done.
      await c
        .get("queue")
        .dispatch(
          contentScheduleQueueTask,
          { generation, scheduleId: row.id },
          { tx },
        );

      return { generation, scheduleId: row.id };
    });

    const { executeContentSchedule } =
      await import("../lib/execute-content-schedule");
    const outcome = await executeContentSchedule(c, claim);
    if (outcome.status === "executed") {
      return c.json({ status: "published" as const }, 200);
    }
    if (outcome.status === "held") {
      return refuse(
        CONTENT_MEMBER_SCHEDULE_CODES.conflict,
        "It cannot be published right now.",
        outcome.reason ?? null,
      );
    }

    return refuse(
      CONTENT_MEMBER_SCHEDULE_CODES.conflict,
      "It was already published or changed.",
    );
  },
});
