import { z } from "@hono/zod-openapi";
import { createContentAccess } from "@vitnode/api/content/server";
import { core_content_revisions as revisions } from "@vitnode/api/database/content";
import { loadPublicPeople } from "@vitnode/api/lib/public-people";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { topicContent } from "@/database/topics";

import { json } from "../lib/json-response";
import { publicTopic } from "../lib/public-condition";
import { titleChanges } from "../lib/title-history";

export const titleHistoryRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/{id}/titles",
    description:
      "Recent public title changes in the current forum, newest first.",
    request: {
      params: z.object({
        id: z.coerce.number().int().positive().max(2147483647),
      }),
    },
    responses: {
      200: json(
        z.object({
          changes: z.array(
            z.object({
              id: z.number(),
              before: z.string(),
              after: z.string(),
              at: z.string(),
              editor: z.string().nullable(),
            }),
          ),
        }),
        "Retained title changes",
      ),
      401: { description: "Sign in first" },
      404: { description: "No readable topic" },
    },
  },
  handler: async c => {
    if (!c.get("user"))
      throw new HTTPException(401, { message: "Sign in first." });
    const { id } = c.req.valid("param");
    const topics = topicContent.table;
    const snapshot = revisions.snapshot;
    const [topic] = await c
      .get("db")
      .select({ forum: topics.forum })
      .from(topics)
      .where(
        and(
          eq(topics.id, id),
          publicTopic(),
          await createContentAccess(c).condition(topicContent, "read"),
        ),
      )
      .limit(1);
    if (!topic) throw new HTTPException(404, { message: "Topic not found." });
    const rows = await c
      .get("db")
      .select({
        id: revisions.id,
        actorUserId: revisions.actorUserId,
        createdAt: revisions.createdAt,
        version: revisions.version,
        title: sql<string | null>`${snapshot} #>> '{fields,title}'`,
        historical: sql<boolean>`${snapshot} ->> 'historical' is not null`,
      })
      .from(revisions)
      .where(
        and(
          eq(revisions.contentTypeId, topicContent.definition.id),
          eq(revisions.itemId, String(id)),
          isNull(revisions.languageId),
          sql`${snapshot} #>> '{fields,forum}' = ${String(topic.forum)}`,
          sql`${snapshot} #>> '{publication,status}' = 'published'`,
          sql`(${snapshot} #>> '{publication,publishedAt}')::timestamp <= ${revisions.createdAt}`,
          sql`${snapshot} #>> '{visibility,hiddenAt}' is null`,
        ),
      )
      .orderBy(desc(revisions.version))
      .limit(20);
    const changes = titleChanges(
      rows.map(row => ({ ...row, at: new Date(row.createdAt).toISOString() })),
    );
    const people = await loadPublicPeople(
      c,
      changes.map(change => change.actorUserId),
    );
    return c.json(
      {
        changes: changes.map(({ actorUserId, ...change }) => ({
          ...change,
          editor:
            actorUserId === null
              ? null
              : (people.get(actorUserId)?.name ?? null),
        })),
      },
      200,
      { "Cache-Control": "private, no-store" },
    );
  },
});
