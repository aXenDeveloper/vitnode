import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { CONTENT_SERIAL_MAX } from "@vitnode/api/content";
import { canGiveFeedback } from "@vitnode/api/content/feedback";
import {
  contentAuthorStanding,
  createContentAccess,
  isContentBaseRowPublic,
  lockContentAuthorStanding,
} from "@vitnode/api/content/server";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { forumTopicFeedbackEvent } from "@/api/event-definitions";
import { loadPollTopic } from "@/api/polls/service";
import { topicFeedback } from "@/database/feedback";
import { topicContent } from "@/database/topics";

import { json } from "../lib/json-response";

const PRIVATE = { "Cache-Control": "private, no-store" };
const params = z.object({
  id: z.coerce.number().int().positive().max(CONTENT_SERIAL_MAX),
});
const schema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("rating"),
    value: z.number().int().min(1).max(5).nullable(),
  }),
  z.object({
    kind: z.literal("vote"),
    value: z.union([z.literal(-1), z.literal(1)]).nullable(),
  }),
]);
const response = json(
  z.object({
    canRespond: z.boolean(),
    average: z.number().nullable(),
    ratings: z.number(),
    score: z.number(),
    vote: z.number().nullable(),
    rating: z.number().nullable(),
  }),
  "Topic totals and the reader’s own feedback",
);

const requireRead = async (c: Context, id: number) => {
  if (!(await createContentAccess(c).canRecord(topicContent, id, "read"))) {
    throw new HTTPException(404);
  }
};

const readFeedback = async (c: Context, id: number) => {
  await requireRead(c, id);
  const user = c.get("user");
  const db = c.get("db");
  const topic = await loadPollTopic(db, id);
  if (!topic || !isContentBaseRowPublic(topic)) throw new HTTPException(404);
  const restricted = user
    ? (await contentAuthorStanding(c, user.id)) !== "allowed"
    : true;
  return {
    canRespond: canGiveFeedback({
      authorId: topic.author,
      closed: topic.closedAt !== null,
      userId: user?.id ?? null,
      restricted,
    }),
    ...(await topicFeedback.read(db, id, user?.id ?? null)),
  };
};

export const topicFeedbackRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/{id}/feedback",
    description: "Ratings and votes for a visible topic",
    request: { params },
    responses: {
      200: response,
      400: { description: "Invalid topic id" },
      404: { description: "Topic unavailable" },
    },
  },
  handler: async c =>
    c.json(await readFeedback(c, c.req.valid("param").id), 200, PRIVATE),
});

export const saveTopicFeedbackRoute = buildRoute({
  route: {
    method: "put",
    path: "/topics/{id}/feedback",
    description: "Replace or withdraw a rating or vote on an open topic",
    request: {
      params,
      body: { content: { "application/json": { schema } }, required: true },
    },
    responses: {
      200: response,
      400: { description: "Invalid rating or vote" },
      401: { description: "Sign in first" },
      403: { description: "Feedback unavailable for this member or topic" },
      404: { description: "Topic unavailable" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const { id } = c.req.valid("param");
    const input = c.req.valid("json");
    await requireRead(c, id);
    const changed = await c.get("db").transaction(async tx => {
      const topic = await loadPollTopic(tx, id, "share");
      if (!topic || !isContentBaseRowPublic(topic))
        throw new HTTPException(404);
      const restricted =
        (await lockContentAuthorStanding(tx, user.id)) !== "allowed";
      if (
        !canGiveFeedback({
          authorId: topic.author,
          closed: topic.closedAt !== null,
          userId: user.id,
          restricted,
        })
      )
        throw new HTTPException(403);
      return await topicFeedback.save(tx, id, user.id, input);
    });
    if (changed) {
      await c.get("events").emit(forumTopicFeedbackEvent, {
        topicId: id,
        kind: input.kind,
        removed: input.value === null,
      });
    }
    return c.json(await readFeedback(c, id), 200, PRIVATE);
  },
});
