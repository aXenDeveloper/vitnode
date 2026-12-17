import type { Context } from "hono";

import { core_content_containers as containers } from "@vitnode/api/database/content-containers";
import { and, eq } from "drizzle-orm";

import { forumContainers } from "@/content/forums";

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
