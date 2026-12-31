import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { CONTENT_SERIAL_MAX, contentPublicItemTag } from "@vitnode/api/content";
import { createContentAccess } from "@vitnode/api/content/server";
import { setPageCacheTags } from "@vitnode/api/lib/page-cache";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { commentContent } from "@/database/comments";
import { topicContent } from "@/database/topics";

import type { SolutionChangeResult } from "../lib/solutions";

import { json } from "../lib/json-response";
import {
  FORUM_SOLUTION_CONFLICT_CODE,
  FORUM_SOLUTION_INELIGIBLE_CODE,
} from "../lib/solution-policy";
import {
  changeTopicSolution,
  loadSolutionTopic,
  readSolutionControls,
  readTopicSolution,
  zodSolutionControls,
  zodTopicSolution,
} from "../lib/solutions";

const PRIVATE = { "Cache-Control": "private, no-store" };

const zodParams = z.object({
  id: z.coerce
    .number()
    .int()
    .positive()
    .max(CONTENT_SERIAL_MAX)
    .openapi({ example: 1 }),
});

const zodExpectedVersion = z.number().int().min(0).openapi({
  description:
    "The solution version the client last saw (`version` from `GET /topics/{id}/solution/controls`); `0` before the first choice.",
  example: 0,
});

const zodError = z.object({ code: z.string() });

const changeResponses = {
  200: json(zodSolutionControls, "The topic's solution after the change"),
  400: { description: "Invalid topic id or body" },
  401: { description: "Not signed in" },
  403: json(
    zodError,
    "Solutions are off in this forum, the topic is closed to its starter, or the viewer is neither its starter nor a moderator of its forum",
  ),
  404: { description: "No public topic the viewer may read" },
  409: json(
    zodError.extend({ current: zodSolutionControls }),
    "The solution changed since `expectedVersion`; `current` is the state to refresh to",
  ),
  422: json(
    zodError,
    "The reply is not a public reply of this topic, or one above it is not public",
  ),
};

const respond = (c: Context, result: SolutionChangeResult) => {
  switch (result.kind) {
    case "conflict":
      return c.json(
        { code: FORUM_SOLUTION_CONFLICT_CODE, current: result.controls },
        409,
        PRIVATE,
      );
    case "done":
      return c.json(result.controls, 200, PRIVATE);
    case "ineligible":
      return c.json({ code: FORUM_SOLUTION_INELIGIBLE_CODE }, 422, PRIVATE);
    case "unauthenticated":
      throw new HTTPException(401);
    case "not_found":
      throw new HTTPException(404, { message: "Topic not found." });
    case "forbidden":
      return c.json({ code: result.code }, 403, PRIVATE);
  }
};

/**
 * A topic's solution as every reader sees it: whether its forum takes
 * solutions and, when the answer is still public, a short excerpt, its author
 * and slug. Cached like the topic itself where everyone may read it.
 */
export const topicSolutionRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/{id}/solution",
    description:
      "A topic's solution: whether its forum takes solutions, and the marked reply's excerpt, author and slug",
    request: { params: zodParams },
    responses: {
      200: json(zodTopicSolution, "The topic's solution"),
      400: { description: "Invalid topic id" },
      404: { description: "No public topic the viewer may read" },
    },
  },
  handler: async c => {
    const topic = await loadSolutionTopic(c, c.req.valid("param").id);
    if (!topic) throw new HTTPException(404, { message: "Topic not found." });

    const state = await readTopicSolution(c, topic);
    if (!(await createContentAccess(c).isOpen(topicContent))) {
      return c.json(state, 200, PRIVATE);
    }
    // A change of the topic (moved, hidden, a new answer) or of the reply
    // (edited, hidden, deleted) expires it.
    setPageCacheTags(c, [
      contentPublicItemTag(topicContent.definition.id, topic.id),
      ...(state.solution
        ? [
            contentPublicItemTag(
              commentContent.definition.id,
              state.solution.commentId,
            ),
          ]
        : []),
    ]);

    return c.json(state, 200);
  },
});

/** What the viewer may do with a topic's solution, and the version to send. */
export const topicSolutionControlsRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/{id}/solution/controls",
    description:
      "Whether the viewer may choose, replace or clear a topic's solution, and its current version",
    request: { params: zodParams },
    responses: {
      200: json(zodSolutionControls, "The viewer's solution controls"),
      400: { description: "Invalid topic id" },
      404: { description: "No public topic the viewer may read" },
    },
  },
  handler: async c => {
    const topic = await loadSolutionTopic(c, c.req.valid("param").id);
    if (!topic) throw new HTTPException(404, { message: "Topic not found." });

    return c.json(await readSolutionControls(c, topic), 200, PRIVATE);
  },
});

/**
 * Marks one reply as the topic's solution, or replaces the current one: the
 * topic's starter while it is open, or a moderator with
 * `can_manage_solutions` in its forum. Choosing the current answer again
 * changes nothing; a stale `expectedVersion` gets `409` with the state to
 * refresh to.
 */
export const updateTopicSolutionRoute = buildRoute({
  route: {
    method: "put",
    path: "/topics/{id}/solution",
    description:
      "Mark a reply as the topic's solution, or replace it, as the topic's starter or a moderator of its forum",
    request: {
      params: zodParams,
      body: {
        content: {
          "application/json": {
            schema: z.object({
              commentId: z
                .number()
                .int()
                .positive()
                .max(CONTENT_SERIAL_MAX)
                .openapi({ example: 7 }),
              expectedVersion: zodExpectedVersion,
            }),
          },
        },
        required: true,
      },
    },
    responses: changeResponses,
  },
  handler: async c => {
    const { commentId, expectedVersion } = c.req.valid("json");

    return respond(
      c,
      await changeTopicSolution(c, {
        commentId,
        expectedVersion,
        topicId: c.req.valid("param").id,
      }),
    );
  },
});

/** Removes a topic's solution; the reply stays where it is. */
export const deleteTopicSolutionRoute = buildRoute({
  route: {
    method: "delete",
    path: "/topics/{id}/solution",
    description:
      "Remove a topic's solution, as the topic's starter or a moderator of its forum",
    request: {
      params: zodParams,
      query: z.object({
        expectedVersion: z.coerce.number().int().min(0).openapi({
          description:
            "The solution version the client last saw, from `GET /topics/{id}/solution/controls`.",
          example: 1,
        }),
      }),
    },
    responses: changeResponses,
  },
  handler: async c =>
    respond(
      c,
      await changeTopicSolution(c, {
        commentId: null,
        expectedVersion: c.req.valid("query").expectedVersion,
        topicId: c.req.valid("param").id,
      }),
    ),
});
