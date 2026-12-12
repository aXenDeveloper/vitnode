import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { CONTENT_ACCESS_PRIVATE_HEADERS } from "@/content/access/server/http";
import { core_users } from "@/database/users";
import { userUpdatedEvent } from "@/events/users";

import { json, requireFollowViewer } from "./follows.lib";

/** A member's follow privacy, in **Settings → Privacy**. */
export const zodMemberFollowSettings = z
  .object({
    /** Other members may follow you. Turning it off keeps existing follows. */
    allowFollowers: z.boolean(),
    /** Everyone may see who follows you and whom you follow. */
    showFollows: z.boolean(),
  })
  .openapi("MemberFollowSettings");

const settingsResponse = json(zodMemberFollowSettings, "Follow privacy");

export const memberFollowSettingsRoute = buildRoute({
  route: {
    method: "get",
    path: "/me/follow-settings",
    description:
      "Whether others may follow the signed-in member, and whether their follower and following lists are public",
    responses: {
      200: settingsResponse,
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const viewer = requireFollowViewer(c);
    const [row] = await c
      .get("db")
      .select({
        allowFollowers: core_users.allowFollowers,
        showFollows: core_users.showFollows,
      })
      .from(core_users)
      .where(eq(core_users.id, viewer.id))
      .limit(1);

    return c.json(
      {
        allowFollowers: row?.allowFollowers ?? true,
        showFollows: row?.showFollows ?? true,
      },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});

export const updateMemberFollowSettingsRoute = buildRoute({
  route: {
    method: "put",
    path: "/me/follow-settings",
    description:
      "Save the signed-in member's follow privacy. Turning off `allowFollowers` stops new follows; existing ones stay until each follower unfollows",
    request: {
      body: {
        content: { "application/json": { schema: zodMemberFollowSettings } },
        required: true,
      },
    },
    responses: {
      200: settingsResponse,
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const viewer = requireFollowViewer(c);
    const { allowFollowers, showFollows } = c.req.valid("json");
    await c
      .get("db")
      .update(core_users)
      .set({ allowFollowers, showFollows })
      .where(eq(core_users.id, viewer.id));
    await c.get("events").emit(userUpdatedEvent, {
      email: viewer.email,
      name: viewer.name,
      userId: viewer.id,
    });

    return c.json(
      { allowFollowers, showFollows },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});
