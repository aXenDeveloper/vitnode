import { buildRoute } from "@/builders";
import { getNotificationState } from "@/models/notifications/inbox";
import { json } from "@/modules/openapi";

import { requireNotificationUser } from "../lib/require-notification-user";
import {
  unauthorizedResponse,
  zodNotificationState,
} from "../notifications.schema";

export const notificationStateRoute = buildRoute({
  route: {
    method: "get",
    description:
      "The signed-in user's unread count and its revision - one primary-key read, never a COUNT(*).",
    path: "/state",
    responses: {
      200: json(zodNotificationState, "Unread state"),
      ...unauthorizedResponse,
    },
  },
  handler: async c => {
    const user = requireNotificationUser(c);

    return c.json(await getNotificationState(c.get("db"), user.id));
  },
});
