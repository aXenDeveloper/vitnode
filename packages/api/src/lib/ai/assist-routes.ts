import type { Context } from "hono";

import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { core_ai_runs } from "@/database/ai";
import { zodAiRunBody } from "@/lib/ai/run.schema";
import { AI_NDJSON_HEADERS, aiNdjsonStream } from "@/lib/ai/stream-response";

export const buildAiStreamRoute = <P extends string>(
  path: P,
  description: string,
) =>
  buildRoute({
    route: {
      method: "post",
      description,
      path,
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: zodAiRunBody } },
        },
      },
      responses: {
        200: {
          content: { "application/x-ndjson": { schema: z.string() } },
          description: "Text deltas, then the run summary",
        },
      },
    },
    handler: async c => {
      const body = c.req.valid("json");

      const stream = await aiNdjsonStream(c, {
        ...body,
        resource: body.resource ?? undefined,
      });

      return new Response(stream, {
        headers: AI_NDJSON_HEADERS,
        status: 200,
      }) as never;
    },
  });

export const buildAiEstimateRoute = <P extends string>(path: P) =>
  buildRoute({
    route: {
      method: "post",
      description:
        "The most a run could cost you, before running it. An upper bound, not a price.",
      path,
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: zodAiRunBody } },
        },
      },
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({
                maxPoints: z.string().nullable(),
                maxUsd: z.string().nullable(),
              }),
            },
          },
          description: "Upper bound",
        },
      },
    },
    handler: async c => {
      const body = c.req.valid("json");
      const estimate = await c.get("ai").estimate({
        ...body,
        resource: body.resource ?? undefined,
      });

      return c.json(estimate, 200);
    },
  });

export const buildAiFeedbackRoute = <P extends string>(
  path: P,
  requireUserId: (c: Context) => number,
) =>
  buildRoute({
    route: {
      method: "post",
      description: "Record whether you accepted an AI suggestion.",
      path,
      request: {
        params: z.object({ id: z.coerce.number().int() }),
        body: {
          required: true,
          content: {
            "application/json": { schema: z.object({ accepted: z.boolean() }) },
          },
        },
      },
      responses: {
        200: {
          content: {
            "application/json": { schema: z.object({ ok: z.literal(true) }) },
          },
          description: "Recorded",
        },
        404: { description: "Not one of your runs" },
      },
    },
    handler: async c => {
      const userId = requireUserId(c);
      const { id } = c.req.valid("param");
      const { accepted } = c.req.valid("json");

      const updated = await c
        .get("db")
        .update(core_ai_runs)
        .set({ accepted, acceptedAt: new Date() })
        .where(
          and(
            eq(core_ai_runs.id, id),
            eq(core_ai_runs.userId, userId),
            eq(core_ai_runs.status, "succeeded"),
          ),
        )
        .returning({ id: core_ai_runs.id });
      if (updated.length === 0) {
        throw new HTTPException(404, { message: "AI run not found" });
      }

      return c.json({ ok: true as const }, 200);
    },
  });
