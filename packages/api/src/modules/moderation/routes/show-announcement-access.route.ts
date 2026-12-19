import { buildRoute } from "@/builders";
import {
  canOnSiteAnnouncements,
  requireAnnouncementActor,
} from "@/lib/announcements/access";
import { ANNOUNCEMENT_SCOPED_PERMISSIONS } from "@/lib/announcements/placements";
import { holdsStaffPermission } from "@/lib/staff-permission";

import { announcementAccessSchema } from "../announcements.schema";
import { json } from "../moderation.schema";

const ACTIONS = ["view", "manage", "publish", "archive"] as const;

export const showAnnouncementAccessRoute = buildRoute({
  route: {
    method: "get",
    path: "/announcements/access",
    description:
      "What the moderator may do with announcements: site-wide, and per placement family whether they hold the permission on at least one resource",
    responses: {
      200: json(announcementAccessSchema, "Announcement permissions"),
      401: { description: "Sign in first" },
      403: { description: "No announcement permission" },
    },
  },
  handler: async c => {
    const { set } = await requireAnnouncementActor(c);
    const placements = c.get("core").announcements?.placements ?? [];

    return c.json(
      {
        families: placements.map(({ definition, pluginId }) => ({
          hierarchical: definition.hierarchical,
          id: definition.id,
          label: definition.label,
          pluginId,
          ...Object.fromEntries(
            ACTIONS.map(action => [
              action,
              holdsStaffPermission(set, {
                module: definition.permissionModule,
                permission: ANNOUNCEMENT_SCOPED_PERMISSIONS[action],
                plugin: pluginId,
              }),
            ]),
          ),
        })) as {
          archive: boolean;
          hierarchical: boolean;
          id: string;
          label: string;
          manage: boolean;
          pluginId: string;
          publish: boolean;
          view: boolean;
        }[],
        site: Object.fromEntries(
          ACTIONS.map(action => [action, canOnSiteAnnouncements(set, action)]),
        ) as Record<(typeof ACTIONS)[number], boolean>,
      },
      200,
    );
  },
});
