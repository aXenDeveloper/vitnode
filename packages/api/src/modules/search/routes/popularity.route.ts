import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { createHash } from "node:crypto";

import { buildRoute } from "@/builders";
import { verifyContentSearchHits } from "@/content/access/server/search";
import { CONTENT_ID_KEY_LENGTH } from "@/content/const";
import { cacheStore } from "@/lib/cache";
import { resolveClientIp } from "@/lib/client-ip";
import { rateLimitKey } from "@/middlewares/rate-limiter.middleware";

const SEARCH_POPULARITY_REPEAT_WINDOW_SECONDS = 30 * 60;

const viewerKey = (c: Context): string => {
  const user = c.get("user");
  if (user) return `user:${user.id}`;

  return `ip:${createHash("sha256")
    .update(rateLimitKey(resolveClientIp(c)))
    .digest("hex")
    .slice(0, 32)}`;
};

export const popularityRoute = buildRoute({
  termsAcceptance: "exempt",
  route: {
    method: "post",
    description:
      "Counts a page view or a search click towards an item's popularity. Repeats from the same viewer within 30 minutes are ignored when Redis is configured.",
    path: "/popularity",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              itemId: z.string().trim().min(1).max(CONTENT_ID_KEY_LENGTH),
              itemType: z.string().trim().min(1).max(100),
              signal: z.enum(["click", "view"]),
            }),
          },
        },
      },
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({ recorded: z.boolean() }),
          },
        },
        description: "Whether the signal counted",
      },
    },
  },
  handler: async c => {
    const { itemId, itemType, signal } = c.req.valid("json");

    const search = c.get("search");
    if (!(await search.isListed(itemType, itemId))) {
      return c.json({ recorded: false });
    }
    const { kept } = await verifyContentSearchHits(c, [{ itemId, itemType }]);
    if (kept.length === 0) return c.json({ recorded: false });

    const isFirstInWindow = await cacheStore(c).acquireLock(
      `search-popularity:${signal}:${itemType}:${itemId}:${viewerKey(c)}`,
      SEARCH_POPULARITY_REPEAT_WINDOW_SECONDS,
    );
    if (!isFirstInWindow) return c.json({ recorded: false });

    await search.recordPopularity({ itemId, itemType, signal });

    return c.json({ recorded: true });
  },
});
