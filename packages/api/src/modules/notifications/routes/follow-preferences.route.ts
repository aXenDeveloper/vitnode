import { buildRoute } from "@/builders";
import { notificationsFollowPreferencesUpdatedEvent } from "@/events/notifications";
import {
  followPreferencesSchema,
  followPreferencesViewSchema,
} from "@/lib/notifications/follow";
import {
  getFollowPreferences,
  updateFollowPreferences,
} from "@/models/notifications/follow-preferences";

import { requireNotificationUser } from "../lib/require-notification-user";
import { unauthorizedResponse } from "../notifications.schema";

const PRIVATE = { "Cache-Control": "private, no-store" } as const;

export const getFollowPreferencesRoute = buildRoute({
  route: {
    method: "get",
    description:
      "The signed-in member's follow defaults: whether a reply starts a follow, and how a new follow delivers.",
    path: "/follow-preferences",
    responses: {
      200: {
        content: {
          "application/json": { schema: followPreferencesViewSchema },
        },
        description: "Follow defaults",
      },
      ...unauthorizedResponse,
    },
  },
  handler: async c => {
    const user = requireNotificationUser(c);

    return c.json(
      await getFollowPreferences(c.get("db"), user.id),
      200,
      PRIVATE,
    );
  },
});

export const updateFollowPreferencesRoute = buildRoute({
  route: {
    method: "put",
    description:
      "Replace the signed-in member's follow defaults. Existing follows keep their delivery.",
    path: "/follow-preferences",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: followPreferencesSchema } },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": { schema: followPreferencesViewSchema },
        },
        description: "Saved follow defaults",
      },
      400: { description: "Malformed settings" },
      ...unauthorizedResponse,
    },
  },
  handler: async c => {
    const user = requireNotificationUser(c);
    const saved = await updateFollowPreferences(
      c.get("db"),
      user.id,
      c.req.valid("json"),
    );
    await c.get("events").emit(notificationsFollowPreferencesUpdatedEvent, {
      autoFollowOnReply: saved.autoFollowOnReply,
      defaultDelivery: saved.defaultDelivery,
      userId: user.id,
    });

    return c.json(saved, 200, PRIVATE);
  },
});
