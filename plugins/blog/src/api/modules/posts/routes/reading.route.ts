import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { CONTENT_PERMISSIONS, CONTENT_SERIAL_MAX } from "@vitnode/api/content";
import { canModerateContent } from "@vitnode/api/content/server";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { postContent } from "@/database/posts";
import { articleReading } from "@/database/reading";
import { manifest } from "@/manifest.gen";

const PRIVATE = { "Cache-Control": "private, no-store" };
const kind = z.enum(["pin", "feature"]);
const idSchema = z.number().int().positive().max(CONTENT_SERIAL_MAX);
const locale = z.string().min(1).max(64);
const scope = z.number().int().min(0).max(CONTENT_SERIAL_MAX);
const canPlace = async (c: Context) =>
  await canModerateContent(c, {
    container: null,
    definition: postContent.definition,
    permission: CONTENT_PERMISSIONS.edit,
    pluginId: manifest.id,
  });

const state = z.object({
  canPlace: z.boolean(),
  items: z.array(
    z.object({
      id: z.number(),
      muted: z.boolean(),
      progress: z.number(),
      readAt: z.string().nullable(),
    }),
  ),
  promoted: z.array(
    z.object({
      id: z.number(),
      title: z.string(),
      slug: z.string(),
      kind,
      expiresAt: z.string().nullable(),
    }),
  ),
});

export const articleReadingRoute = buildRoute({
  route: {
    method: "get",
    path: "/reading",
    description: "Reading state and active placements visible to this reader",
    request: {
      query: z.object({
        ids: z.string().regex(/^[1-9]\d{0,9}(,[1-9]\d{0,9}){0,49}$/),
        locale,
        scope: z.coerce.number().int().min(0).max(CONTENT_SERIAL_MAX),
      }),
    },
    responses: {
      200: {
        description: "Reader state",
        content: { "application/json": { schema: state } },
      },
      400: { description: "Invalid article ids" },
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const ids = query.ids.split(",").map(Number);
    if (ids.some(id => id > CONTENT_SERIAL_MAX)) throw new HTTPException(400);
    const db = c.get("db");
    const user = c.get("user");
    const service = postContent.publicService?.(c);
    if (!service?.findManyByIds) throw new HTTPException(500);

    const candidates = await articleReading.active(db, query.scope);
    const posts = await service.findManyByIds(
      [...new Set([...ids, ...candidates.map(row => row.itemId)])],
      {
        locale: query.locale,
        select: ["id", "categoryId", "title", "friendlyUrl"],
      },
    );
    const readable = new Map(posts.map(post => [post.id, post]));
    const personal = user
      ? await articleReading.read(db, user.id, [...readable.keys()])
      : [];
    const muted = new Set(
      personal.filter(row => row.muted).map(row => row.itemId),
    );
    const requested = new Set(ids);
    return c.json(
      {
        canPlace: await canPlace(c),
        items: personal
          .filter(row => requested.has(row.itemId))
          .map(row => ({
            id: row.itemId,
            muted: row.muted,
            progress: row.progress,
            readAt: row.readAt?.toISOString() ?? null,
          })),
        promoted: candidates.flatMap(row => {
          const post = readable.get(row.itemId);
          if (!post || (muted.has(row.itemId) && !requested.has(row.itemId)))
            return [];
          if (row.scope && !post.categoryId.includes(row.scope)) return [];
          return [
            {
              id: row.itemId,
              kind: row.kind,
              title: post.title,
              slug: post.friendlyUrl,
              expiresAt: row.expiresAt?.toISOString() ?? null,
            },
          ];
        }),
      },
      200,
      PRIVATE,
    );
  },
});

const change = z.object({
  id: idSchema,
  locale,
  action: z.union([
    z.object({ progress: z.number().int().min(0).max(100) }).strict(),
    z.object({ muted: z.boolean() }).strict(),
    z
      .object({
        kind,
        enabled: z.boolean(),
        scope,
        expiresAt: z.iso.datetime().nullable(),
      })
      .strict(),
  ]),
});

export const updateArticleReadingRoute = buildRoute({
  route: {
    method: "put",
    path: "/reading",
    description: "Save a reading position or moderate an article placement",
    request: {
      body: {
        content: { "application/json": { schema: change } },
        required: true,
      },
    },
    responses: {
      200: {
        description: "Updated",
        content: {
          "application/json": { schema: z.object({ saved: z.boolean() }) },
        },
      },
      400: { description: "Invalid placement or progress" },
      401: { description: "Sign in first" },
      403: { description: "Missing article edit permission" },
      404: { description: "No readable article" },
    },
  },
  handler: async c => {
    const user = c.get("user");
    if (!user) throw new HTTPException(401);
    const input = c.req.valid("json");
    const { id, action } = input;
    const service = postContent.publicService?.(c);
    const post = await service?.findById(id, {
      locale: input.locale,
      select: ["id", "categoryId"],
    });
    if (!post) throw new HTTPException(404);
    const db = c.get("db");
    if ("kind" in action) {
      if (!(await canPlace(c))) throw new HTTPException(403);
      if (action.scope && !post.categoryId.includes(action.scope))
        throw new HTTPException(400);
      const expiresAt = action.expiresAt ? new Date(action.expiresAt) : null;
      if (expiresAt && expiresAt.getTime() <= Date.now())
        throw new HTTPException(400);
      await articleReading.place(db, user.id, id, { ...action, expiresAt });
    } else {
      await articleReading.save(db, user.id, id, action);
    }
    return c.json({ saved: true }, 200, PRIVATE);
  },
});
