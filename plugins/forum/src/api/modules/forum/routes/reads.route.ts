import { z } from "@hono/zod-openapi";
import { CONTENT_SERIAL_MAX } from "@vitnode/api/content";
import { sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { forum_read_markers, forum_topic_reads } from "@/database/reads";
import { topicContent } from "@/database/topics";

import { json } from "../lib/json-response";
import {
  countPublicComments,
  loadFirstUnreadSlug,
  loadLastReadAt,
  loadReadCounts,
  parseTopicIds,
  zodTopicIds,
  zodTopicIdsQuery,
} from "../lib/reads";

const PRIVATE = { "Cache-Control": "private, no-store" };

const zodReadItems = z.object({
  items: z.array(
    z.object({
      id: z.number(),
      /** Public comments the member had read; fewer than now means new replies. */
      readCount: z.number(),
    }),
  ),
});

/**
 * The signed-in member's read state for a page of topics: for each topic
 * they have read, how many of its public comments they had read. Topics left
 * out are unread, or not theirs to read. Private: never shared or cached.
 */
export const topicReadsRoute = buildRoute({
  // Passive read markers: a member with a pending Terms acceptance still browses.
  termsAcceptance: "exempt",
  route: {
    method: "get",
    path: "/reads",
    description:
      "The signed-in member's read state for the given topics: how many public comments of each they had read",
    request: { query: zodTopicIdsQuery },
    responses: {
      200: json(zodReadItems, "Read topics; unread ones are left out"),
      400: { description: "Invalid topic ids" },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const ids = parseTopicIds(c.req.valid("query").ids);
    const service = topicContent.publicService?.(c);
    if (!service?.findReadableIds) {
      throw new HTTPException(500, { message: "Topics have no public API." });
    }

    // "Mark all read" counts every topic, so ask only about readable ones.
    const readable = await service.findReadableIds([...new Set(ids)]);
    const counts = await loadReadCounts(c, user.id, readable);

    return c.json(
      {
        items: [...counts].map(([id, readCount]) => ({ id, readCount })),
      },
      200,
      PRIVATE,
    );
  },
});

/**
 * When the signed-in member last read one topic, so its page can draw the
 * **Unread comments** line above what is new since. Read it before the page
 * marks the topic read again. A topic the member may not read answers like
 * one never read. Private: never shared or cached.
 */
export const topicLastReadRoute = buildRoute({
  // Passive read markers: a member with a pending Terms acceptance still browses.
  termsAcceptance: "exempt",
  route: {
    method: "get",
    path: "/topics/{id}/read",
    description:
      "When the signed-in member last read the topic, or null when never",
    request: {
      params: z.object({
        id: z.coerce.number().int().positive().max(CONTENT_SERIAL_MAX),
      }),
    },
    responses: {
      200: json(
        z.object({
          firstUnreadSlug: z.string().nullable(),
          readAt: z.string().nullable(),
        }),
        "Last visit and the first visible reply published since then",
      ),
      400: { description: "Invalid topic id" },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const { id } = c.req.valid("param");
    const service = topicContent.publicService?.(c);
    if (!service?.findReadableIds) {
      throw new HTTPException(500, { message: "Topics have no public API." });
    }

    const [readable] = await service.findReadableIds([id]);
    const readAt =
      readable === undefined ? null : await loadLastReadAt(c, user.id, id);

    const firstUnreadSlug = readAt
      ? await loadFirstUnreadSlug(c, user.id, id, readAt)
      : null;

    return c.json(
      { firstUnreadSlug, readAt: readAt?.toISOString() ?? null },
      200,
      PRIVATE,
    );
  },
});

/**
 * Marks topics read for the signed-in member, up to their comments now.
 * Topics the member may not read are skipped.
 */
export const markTopicsReadRoute = buildRoute({
  // Passive read markers: a member with a pending Terms acceptance still browses.
  termsAcceptance: "exempt",
  route: {
    method: "post",
    path: "/reads",
    description:
      "Marks topics read for the signed-in member, with every public comment they have now",
    request: {
      body: {
        content: {
          "application/json": { schema: z.object({ ids: zodTopicIds }) },
        },
        required: true,
      },
    },
    responses: {
      200: json(zodReadItems, "The topics marked read"),
      400: { description: "Invalid topic ids" },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const { ids } = c.req.valid("json");
    const service = topicContent.publicService?.(c);
    if (!service?.findReadableIds) {
      throw new HTTPException(500, { message: "Topics have no public API." });
    }

    // Read with the member's access: a topic they may not read is skipped.
    const readable = await service.findReadableIds([...new Set(ids)]);
    const counts = await countPublicComments(c, readable);
    const items = readable.map(id => ({ id, readCount: counts.get(id) ?? 0 }));

    if (items.length > 0) {
      await c
        .get("db")
        .insert(forum_topic_reads)
        .values(
          items.map(item => ({
            commentCount: item.readCount,
            topicId: item.id,
            userId: user.id,
          })),
        )
        .onConflictDoUpdate({
          set: {
            commentCount: sql`excluded."commentCount"`,
            readAt: sql`now()`,
          },
          target: [forum_topic_reads.userId, forum_topic_reads.topicId],
        });
    }

    return c.json({ items }, 200, PRIVATE);
  },
});

/**
 * "Mark all read" for the signed-in member: every topic and comment published
 * until now counts as read, in every forum.
 */
export const markAllReadRoute = buildRoute({
  // Passive read markers: a member with a pending Terms acceptance still browses.
  termsAcceptance: "exempt",
  route: {
    method: "post",
    path: "/reads/all",
    description:
      "Marks every topic and comment published until now read for the signed-in member",
    responses: {
      200: json(
        z.object({ allReadAt: z.string() }),
        "Everything until `allReadAt` is read",
      ),
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const allReadAt = new Date();

    await c
      .get("db")
      .insert(forum_read_markers)
      .values({ allReadAt, userId: user.id })
      .onConflictDoUpdate({
        set: { allReadAt },
        target: forum_read_markers.userId,
      });

    return c.json({ allReadAt: allReadAt.toISOString() }, 200, PRIVATE);
  },
});
