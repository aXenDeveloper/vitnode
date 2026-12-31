import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";

import { json } from "../lib/json-response";
import { previewBranches, restructureTopic } from "../lib/restructure";

const id = z.number().int().positive().max(2147483647);
const params = z.object({
  id: z.coerce.number().int().positive().max(2147483647),
});
const expected = z
  .array(z.object({ id, version: z.number().int().positive() }))
  .min(1)
  .max(100);
const path = "/topics/{id}/restructure";
const headers = { "Cache-Control": "private, no-store" };
const failures = {
  400: { description: "Invalid topic or reply selection" },
  401: { description: "Sign in first" },
  403: { description: "Missing moderator permission" },
  404: { description: "The topic is unavailable" },
  409: { description: "The discussion changed or cannot be moved" },
};

const preview = buildRoute({
  route: {
    method: "get",
    path,
    description:
      "Review top-level replies and their branch sizes before merging or splitting a discussion",
    request: { params },
    responses: {
      ...failures,
      200: json(
        z.object({
          branches: z.array(
            z.object({ id, count: z.number(), excerpt: z.string() }),
          ),
          expected,
        }),
        "Replies available for moderation",
      ),
    },
  },
  handler: async c =>
    c.json(await previewBranches(c, c.req.valid("param").id), 200, headers),
});

const change = buildRoute({
  rateLimit: "contentWrite",
  route: {
    method: "post",
    path,
    description:
      "Merge all replies into another topic or split complete branches into a new topic in this forum",
    request: {
      params,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.discriminatedUnion("action", [
              z.object({
                action: z.literal("merge"),
                destinationId: id,
                expected,
              }),
              z.object({
                action: z.literal("split"),
                title: z.string().trim().min(3).max(200),
                introduction: z.string().trim().min(1).max(1000),
                roots: z.array(id).min(1).max(100),
                expected,
              }),
            ]),
          },
        },
      },
    },
    responses: {
      ...failures,
      200: json(
        z.object({ destinationId: id, count: z.number() }),
        "New location and number of replies moved",
      ),
    },
  },
  handler: async c =>
    c.json(
      await restructureTopic(c, c.req.valid("param").id, c.req.valid("json")),
      200,
      headers,
    ),
});

export const restructureRoutes = [preview, change] as const;
