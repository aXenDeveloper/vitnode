import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { CONTENT_ACCESS_REQUIRED_CODE } from "@vitnode/api/content";
import { createContentAccess } from "@vitnode/api/content/server";
import { core_content_containers as containers } from "@vitnode/api/database/content-containers";
import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { forumContainers } from "@/content/forums";

import { json } from "./json-response";

export const forumReadErrors = {
  400: { description: "Invalid query parameters" },
  403: json(
    z.object({
      accessRequired: z.literal(true),
      code: z.literal(CONTENT_ACCESS_REQUIRED_CODE),
    }),
    "The viewer may see the forum but not read its topics",
  ),
  404: { description: "No forum the viewer may see" },
};

/** An invisible forum is not found. Only a visible one may request access. */
export const forumReadError = async (c: Context, forumId: number) => {
  const access = createContentAccess(c);
  if (!(await access.canScope(forumContainers.id, forumId, "view"))) {
    throw new HTTPException(404, { message: "Forum not found." });
  }
  if (await access.canScope(forumContainers.id, forumId, "read")) return null;

  return c.json(
    { accessRequired: true as const, code: CONTENT_ACCESS_REQUIRED_CODE },
    403,
    { "Cache-Control": "private, no-store" },
  );
};

/** The same depth as the forum header. Apply the visitor's read access separately. */
export const feedForumIds = async (c: Context, forumId: number) => {
  const children = await c
    .get("db")
    .select({ id: containers.id })
    .from(containers)
    .where(
      and(
        eq(containers.definitionId, forumContainers.id),
        eq(containers.parentId, forumId),
      ),
    )
    .orderBy(containers.id);
  return [forumId, ...children.map(child => child.id)];
};
