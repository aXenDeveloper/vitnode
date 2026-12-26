import { z } from "@hono/zod-openapi";
import { loadStaffPermissionsOfUsers } from "@vitnode/api/lib/check-staff-permission";
import { and, eq, inArray } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { TOPIC_STAFF_MAX_AUTHORS } from "@/content/topic-staff";
import { commentContent } from "@/database/comments";

import { json } from "../lib/json-response";
import { publicComment } from "../lib/public-condition";
import { loadSolutionTopic } from "../lib/solutions";

const AUTHOR_IDS = new RegExp(
  `^[1-9]\\d{0,8}(,[1-9]\\d{0,8}){0,${TOPIC_STAFF_MAX_AUTHORS - 1}}$`,
);

export const topicStaffRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/{id}/staff",
    description: `Which of up to ${TOPIC_STAFF_MAX_AUTHORS} people who replied in a topic are staff`,
    request: {
      params: z.object({
        id: z.coerce.number().int().positive().max(2147483647),
      }),
      query: z.object({
        authors: z.string().regex(AUTHOR_IDS).openapi({ example: "1,2,3" }),
      }),
    },
    responses: {
      200: json(z.object({ ids: z.array(z.number()) }), "User ids of staff"),
      404: { description: "Topic unavailable" },
    },
  },
  handler: async c => {
    const topicId = c.req.valid("param").id;
    if (!(await loadSolutionTopic(c, topicId))) throw new HTTPException(404);

    // Only people with a public reply here, so nobody can look up who else is
    // on the staff.
    const comments = commentContent.table;
    const rows = await c
      .get("db")
      .selectDistinct({ id: comments.author })
      .from(comments)
      .where(
        and(
          eq(comments.topic, topicId),
          inArray(
            comments.author,
            c.req.valid("query").authors.split(",").map(Number),
          ),
          publicComment(),
        ),
      );
    const userIds = rows.flatMap(row => row.id ?? []);
    const [admins, moderators] = await Promise.all([
      loadStaffPermissionsOfUsers(c, { type: "admin", userIds }),
      loadStaffPermissionsOfUsers(c, { type: "moderator", userIds }),
    ]);

    return c.json(
      {
        ids: userIds.filter(id =>
          [admins, moderators].some(staff => staff.get(id)?.staff),
        ),
      },
      200,
    );
  },
});
