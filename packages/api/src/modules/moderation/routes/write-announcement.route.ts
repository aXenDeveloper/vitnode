import type { Context } from "hono";

import { and, eq } from "drizzle-orm";

import type { AnnouncementActor } from "@/lib/announcements/access";
import type {
  AnnouncementFailure,
  AnnouncementRecord,
  AnnouncementResult,
} from "@/lib/announcements/service";

import { buildRoute } from "@/builders";
import { core_announcements } from "@/database/announcements";
import {
  requireAnnouncementActor,
  viewableAnnouncementsCondition,
} from "@/lib/announcements/access";
import {
  changeAnnouncementStatus,
  createAnnouncement,
  updateAnnouncement,
} from "@/lib/announcements/service";

import {
  announcementCreateBody,
  announcementErrors,
  announcementIdParams,
  announcementStatusBody,
  announcementUpdateBody,
  announcementViewSchema,
} from "../announcements.schema";
import { serializeAnnouncements } from "../lib/announcements-view";
import { json } from "../moderation.schema";
import { body } from "../warnings.schema";

const failureBody = (error: AnnouncementFailure) => ({
  error: error.code,
  ...(error.currentVersion === undefined
    ? {}
    : { currentVersion: error.currentVersion }),
  ...(error.denied ? { denied: error.denied } : {}),
});

/** A row outside the moderator's view is the same 404 as a missing one. */
const isVisible = async (c: Context, actor: AnnouncementActor, id: number) => {
  const [row] = await c
    .get("db")
    .select({ id: core_announcements.id })
    .from(core_announcements)
    .where(
      and(
        eq(core_announcements.id, id),
        await viewableAnnouncementsCondition(c, actor.set),
      ),
    )
    .limit(1);

  return row !== undefined;
};

const respond = async (
  c: Context,
  actor: AnnouncementActor,
  result: AnnouncementResult<AnnouncementRecord>,
) => {
  if ("error" in result) {
    return { body: failureBody(result.error), status: result.error.status };
  }
  const [view] = await serializeAnnouncements(c, actor, [result.ok]);

  return { body: view, status: 200 as const };
};

export const createAnnouncementRoute = buildRoute({
  route: {
    method: "post",
    path: "/announcements",
    description:
      "Create an announcement as a draft, or publish it now or for its start. Needs manage (and for publishing, publish) on the site or on every selected target",
    request: body(announcementCreateBody),
    responses: {
      200: json(announcementViewSchema, "The announcement"),
      ...announcementErrors,
    },
  },
  handler: async c => {
    const actor = await requireAnnouncementActor(c);
    const { announcement, intent, requestKey } = c.req.valid("json");
    const result = await respond(
      c,
      actor,
      await createAnnouncement(c, actor, {
        input: announcement,
        intent,
        requestKey,
      }),
    );
    if (result.status === 200 && result.body) {
      return c.json(result.body, 200);
    }

    return c.json(
      result.body as ReturnType<typeof failureBody>,
      result.status as AnnouncementFailure["status"],
    );
  },
});

export const updateAnnouncementRoute = buildRoute({
  route: {
    method: "put",
    path: "/announcements/{id}",
    description:
      "Edit an announcement at the version the editor loaded. Both the old and the new placement must be the moderator's; a published one also needs publish on both",
    request: { params: announcementIdParams, ...body(announcementUpdateBody) },
    responses: {
      200: json(announcementViewSchema, "The announcement"),
      ...announcementErrors,
    },
  },
  handler: async c => {
    const actor = await requireAnnouncementActor(c);
    const { id } = c.req.valid("param");
    if (!(await isVisible(c, actor, id))) {
      return c.json({ error: "not_found" }, 404);
    }
    const { announcement, intent, version } = c.req.valid("json");
    const result = await respond(
      c,
      actor,
      await updateAnnouncement(c, actor, {
        id,
        input: announcement,
        intent,
        version,
      }),
    );
    if (result.status === 200 && result.body) {
      return c.json(result.body, 200);
    }

    return c.json(
      result.body as ReturnType<typeof failureBody>,
      result.status as AnnouncementFailure["status"],
    );
  },
});

export const changeAnnouncementStatusRoute = buildRoute({
  route: {
    method: "post",
    path: "/announcements/{id}/status",
    description:
      "Publish a draft, pause or resume a published announcement, or archive it. Resuming one whose end has passed needs a new `endsAt`",
    request: { params: announcementIdParams, ...body(announcementStatusBody) },
    responses: {
      200: json(announcementViewSchema, "The announcement"),
      ...announcementErrors,
    },
  },
  handler: async c => {
    const actor = await requireAnnouncementActor(c);
    const { id } = c.req.valid("param");
    if (!(await isVisible(c, actor, id))) {
      return c.json({ error: "not_found" }, 404);
    }
    const { action, endsAt, version } = c.req.valid("json");
    const result = await respond(
      c,
      actor,
      await changeAnnouncementStatus(c, actor, {
        action,
        endsAt,
        id,
        version,
      }),
    );
    if (result.status === 200 && result.body) {
      return c.json(result.body, 200);
    }

    return c.json(
      result.body as ReturnType<typeof failureBody>,
      result.status as AnnouncementFailure["status"],
    );
  },
});
