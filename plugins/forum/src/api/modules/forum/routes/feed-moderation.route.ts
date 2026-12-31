import { z } from "@hono/zod-openapi";
import { CONTENT_PERMISSIONS, CONTENT_SERIAL_MAX } from "@vitnode/api/content";
import {
  canModerateContent,
  createContentAccess,
  resolveContentRowContainer,
} from "@vitnode/api/content/server";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { forumContainers } from "@/content/forums";
import { topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";

import { feedForumIds } from "../lib/feed-scope";
import { json } from "../lib/json-response";

/** Scoped moderator grants, separate from the shared feed and from author rights. */
export const feedModerationRoute = buildRoute({
  route: {
    method: "get",
    path: "/feed/moderation",
    description:
      "Topic moderation permissions in a forum and its readable subforums",
    request: {
      query: z.object({
        forumId: z.coerce.number().int().positive().max(CONTENT_SERIAL_MAX),
      }),
    },
    responses: {
      200: json(
        z.object({
          items: z.array(
            z.object({
              forumId: z.number(),
              canPin: z.boolean(),
              canClose: z.boolean(),
              canDelete: z.boolean(),
              canMove: z.boolean(),
            }),
          ),
        }),
        "Moderator grants",
      ),
      401: { description: "Not signed in" },
      404: { description: "No readable forum" },
    },
  },
  handler: async c => {
    if (!c.get("user")) throw new HTTPException(401);
    const { forumId } = c.req.valid("query");
    const access = createContentAccess(c);
    // The read policy also checks view on this forum and every ancestor.
    const readable = async (id: number) =>
      access.canScope(forumContainers.id, id, "read");
    if (!(await readable(forumId))) throw new HTTPException(404);
    const ids = await feedForumIds(c, forumId);
    const { definition } = topicContent;
    const grants = await Promise.all(
      ids.map(async id => {
        if (id !== forumId && !(await readable(id))) return null;
        const container = await resolveContentRowContainer(
          c,
          c.get("db"),
          definition,
          { forum: id },
        );
        const may = async (permission: string) =>
          await canModerateContent(c, {
            container,
            definition,
            permission,
            pluginId: manifest.id,
          });
        const [canPin, canClose, canMove, canDelete] = await Promise.all([
          may(CONTENT_PERMISSIONS.edit),
          may(CONTENT_PERMISSIONS.close),
          may(CONTENT_PERMISSIONS.move),
          may(CONTENT_PERMISSIONS.delete),
        ]);
        return { forumId: id, canPin, canClose, canMove, canDelete };
      }),
    );
    return c.json({ items: grants.filter(item => item !== null) }, 200, {
      "Cache-Control": "private, no-store",
    });
  },
});
