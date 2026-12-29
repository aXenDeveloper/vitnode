import { and, eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_announcements } from "@/database/announcements";
import {
  requireAnnouncementActor,
  viewableAnnouncementsCondition,
} from "@/lib/announcements/access";
import { loadAnnouncementRecords } from "@/lib/announcements/service";

import {
  announcementErrors,
  announcementIdParams,
  announcementViewSchema,
} from "../announcements.schema";
import { serializeAnnouncements } from "../lib/announcements-view";
import { json } from "../moderation.schema";

export const showAnnouncementRoute = buildRoute({
  route: {
    method: "get",
    path: "/announcements/{id}",
    description:
      "One announcement with its targets, audience and what the moderator may do with it. Outside the moderator's scope it is a 404",
    request: { params: announcementIdParams },
    responses: {
      200: json(announcementViewSchema, "The announcement"),
      401: announcementErrors[401],
      403: { description: "No announcement permission" },
      404: announcementErrors[404],
    },
  },
  handler: async c => {
    const actor = await requireAnnouncementActor(c);
    const { id } = c.req.valid("param");
    const db = c.get("db");
    const [visible] = await db
      .select({ id: core_announcements.id })
      .from(core_announcements)
      .where(
        and(
          eq(core_announcements.id, id),
          await viewableAnnouncementsCondition(c, actor.set),
        ),
      )
      .limit(1);
    if (!visible) return c.json({ error: "not_found" }, 404);

    const records = await loadAnnouncementRecords(db, [id]);
    const [view] = await serializeAnnouncements(c, actor, records);
    if (!view) return c.json({ error: "not_found" }, 404);

    return c.json(view, 200);
  },
});
