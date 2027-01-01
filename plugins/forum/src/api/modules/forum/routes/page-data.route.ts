import { z } from "@hono/zod-openapi";
import { CONTENT_SERIAL_MAX } from "@vitnode/api/content";
import { readPagePart } from "@vitnode/api/lib/page-data";

import { buildRoute } from "@/api/builders";
import { forumTopicPage } from "@/editable-pages/forum-topic";
import { manifest } from "@/manifest.gen";

import { json } from "../lib/json-response";

const base = `/api/${manifest.id}`;
const headers = { "Cache-Control": "private, no-store" };
const parts = z.object({
  parts: z.array(
    z.object({ path: z.string(), body: z.unknown(), private: z.boolean() }),
  ),
});
const identity = z.object({
  id: z.number().int().positive(),
  forum: z.number().int().positive(),
});

/** Fixed reads only. A plugin never receives URLs or headers to dispatch from a browser. */
export const topicPageRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/page/{slug}",
    description:
      "The topic and the first page of replies for a client navigation",
    request: {
      params: z.object({
        slug: z
          .string()
          .min(1)
          .max(512)
          .regex(/^[^/\\?#%]+$/u)
          .refine(slug => slug !== "." && slug !== ".."),
      }),
      query: z.object({
        locale: z.string().min(1).max(64),
        stats: z.enum(["0", "1"]),
        layout: z.enum(["0", "1"]),
      }),
    },
    responses: {
      200: json(
        parts,
        "Topic page reads, subject to the same visibility rules as the individual routes",
      ),
    },
  },
  handler: async c => {
    const { locale, stats, layout } = c.req.valid("query");
    const slug = encodeURIComponent(c.req.valid("param").slug);
    const topic = await readPagePart(c, `${base}/content/topics/${slug}`);
    const record = identity.safeParse(topic?.body);
    // Redirect, hidden, denied and missing details retain the original route semantics.
    if (!topic || !record.success) return c.json({ parts: [] }, 200, headers);
    const { id, forum } = record.data;
    const page = await Promise.all([
      readPagePart(
        c,
        `${base}/content/forums/${forum}?${new URLSearchParams({ locale })}`,
      ),
      readPagePart(c, `${base}/content/topics/delivery/item/${id}`),
      readPagePart(c, `${base}/content/comments/thread?root=${id}&first=20`),
      readPagePart(
        c,
        `${base}/content/comments/thread/activity?${new URLSearchParams({ root: String(id), locale })}`,
      ),
      readPagePart(c, `${base}/forum/topics/${id}/solution`),
      readPagePart(c, `${base}/forum/topics/${id}/prefix`),
      stats === "1" ? readPagePart(c, `${base}/forum/stats/forums`) : null,
      layout === "1"
        ? readPagePart(
            c,
            `/api/@vitnode/core/pages/layout?${new URLSearchParams({ pageId: forumTopicPage.id })}`,
          )
        : null,
    ]);
    return c.json(
      { parts: [topic, ...page.filter(part => part !== null)] },
      200,
      headers,
    );
  },
});

export const topicViewerRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/{id}/viewer",
    description:
      "The current reader's topic actions, follow state, solution controls and last read",
    request: {
      params: z.object({
        id: z.coerce.number().int().positive().max(CONTENT_SERIAL_MAX),
      }),
    },
    responses: { 200: json(parts, "Private topic controls") },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const results = await Promise.all([
      readPagePart(c, `${base}/forum/topics/${id}/pin`),
      readPagePart(c, `${base}/content/topics/permissions?ids=${id}`),
      c.get("user")
        ? readPagePart(c, `${base}/content/topics/${id}/follow`)
        : null,
      c.get("user")
        ? readPagePart(c, `${base}/forum/topics/${id}/solution/controls`)
        : null,
      c.get("user") ? readPagePart(c, `${base}/forum/topics/${id}/read`) : null,
    ]);
    return c.json(
      { parts: results.filter(part => part !== null) },
      200,
      headers,
    );
  },
});
