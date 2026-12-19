import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import {
  canOnAnnouncementTarget,
  requireAnnouncementActor,
} from "@/lib/announcements/access";
import { findAnnouncementPlacement } from "@/lib/announcements/placements";

import {
  announcementErrors,
  placementResourceSchema,
} from "../announcements.schema";
import { json } from "../moderation.schema";

const PAGE_SIZE = 50;

export const listAnnouncementPlacementsRoute = buildRoute({
  route: {
    method: "get",
    path: "/announcements/placements/{family}",
    description:
      "Resources of one placement family the moderator may manage notices in, with whether they may publish there and include descendants",
    request: {
      params: z.object({ family: z.string().min(1).max(64) }),
      query: z.object({
        search: z.string().trim().max(100).optional(),
        cursor: z.coerce.number().int().min(0).max(100_000).optional(),
      }),
    },
    responses: {
      200: json(
        z.object({
          items: z.array(placementResourceSchema),
          nextCursor: z.number().nullable(),
        }),
        "One page of resources",
      ),
      401: announcementErrors[401],
      403: { description: "No announcement permission" },
      404: announcementErrors[404],
    },
  },
  handler: async c => {
    const actor = await requireAnnouncementActor(c);
    const { family } = c.req.valid("param");
    const { cursor = 0, search } = c.req.valid("query");
    const placement = findAnnouncementPlacement(c, family);
    if (!placement) return c.json({ error: "not_found" }, 404);

    const needle = search?.toLowerCase();
    const allowed = (await placement.definition.list(c))
      .filter(
        resource =>
          !needle ||
          resource.label.toLowerCase().includes(needle) ||
          resource.context.some(name => name.toLowerCase().includes(needle)),
      )
      .map(resource => {
        const can = (action: "manage" | "publish", tree: boolean) =>
          (!tree ||
            (placement.definition.hierarchical && resource.hasChildren)) &&
          canOnAnnouncementTarget(actor.set, placement, {
            action,
            chain: resource.chain,
            includeDescendants: tree,
          });

        return {
          context: resource.context,
          hasChildren: resource.hasChildren,
          id: resource.id,
          label: resource.label,
          manage: can("manage", false),
          manageTree: can("manage", true),
          publish: can("publish", false),
          publishTree: can("publish", true),
        };
      })
      // Only what the moderator could select: no resource outside their grants.
      .filter(resource => resource.manage);
    const items = allowed.slice(cursor, cursor + PAGE_SIZE);

    return c.json(
      {
        items,
        nextCursor:
          cursor + PAGE_SIZE < allowed.length ? cursor + PAGE_SIZE : null,
      },
      200,
    );
  },
});
