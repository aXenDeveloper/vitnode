import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { CONTENT_SERIAL_MAX } from "@vitnode/api/content";
import {
  createContentAccess,
  createContentPublicWriteService,
  resolveContentRowContainer,
  throwContentPublicWriteError,
} from "@vitnode/api/content/server";
import { core_content_containers } from "@vitnode/api/database/content-containers";
import { setPageCacheTags } from "@vitnode/api/lib/page-cache";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { canEditTopicsIn, prefixesForRoles } from "@/api/prefixes/access";
import { loadPrefixLabels, PREFIXES_CACHE_TAG } from "@/api/prefixes/labels";
import { forumContainers } from "@/content/forums";
import {
  forumPrefixIds,
  zodPrefixLabel,
  zodPrefixOptions,
} from "@/content/prefix";
import { topicRef } from "@/content/refs";
import { forum_prefix_aliases, forum_prefixes } from "@/database/prefixes";
import { topicContent } from "@/database/topics";
import { manifest } from "@/manifest.gen";

import { json } from "../lib/json-response";
import { readableForumIds } from "./list-forum-stats.route";

const PRIVATE = { "Cache-Control": "private, no-store" };

const zodParams = z.object({
  id: z.coerce
    .number()
    .int()
    .positive()
    .max(CONTENT_SERIAL_MAX)
    .openapi({ example: 1 }),
});

const zodTopicPrefix = z.object({ prefix: zodPrefixLabel.nullable() });

/** The forums this viewer may read, each with its prefix settings. */
const loadForums = async (c: Context, forumId: number | undefined) => {
  const [allowed, rows] = await Promise.all([
    readableForumIds(c),
    c
      .get("db")
      .select({
        id: core_content_containers.id,
        metadata: core_content_containers.metadata,
      })
      .from(core_content_containers)
      .where(
        and(
          eq(core_content_containers.definitionId, forumContainers.id),
          forumId === undefined
            ? undefined
            : eq(core_content_containers.id, forumId),
        ),
      ),
  ]);

  return rows.flatMap(({ id, metadata }) => {
    const ids = forumPrefixIds(metadata.prefixes);

    return ids.length > 0 && (!allowed || allowed.has(id))
      ? [{ id, ids, required: metadata.prefixRequired === true }]
      : [];
  });
};

/** The prefixes of every forum the viewer may read, or of one. */
export const prefixOptionsRoute = buildRoute({
  route: {
    method: "get",
    path: "/prefixes",
    description:
      "Topic prefixes per readable forum: what each offers, in its order, which of them the viewer may choose, and whether a new topic needs one",
    request: {
      query: z.object({
        forumId: z.coerce
          .number()
          .int()
          .positive()
          .max(CONTENT_SERIAL_MAX)
          .optional(),
      }),
    },
    responses: { 200: json(zodPrefixOptions, "Prefixes by forum") },
  },
  handler: async c => {
    setPageCacheTags(c, [PREFIXES_CACHE_TAG]);
    const db = c.get("db");
    const forums = await loadForums(c, c.req.valid("query").forumId);
    const ids = [...new Set(forums.flatMap(forum => forum.ids))];
    if (ids.length === 0) return c.json({ forums: [], prefixes: [] }, 200);

    const [rows, aliases] = await Promise.all([
      db
        .select()
        .from(forum_prefixes)
        .where(
          and(
            inArray(forum_prefixes.id, ids),
            ne(forum_prefixes.status, "merged"),
          ),
        )
        .orderBy(asc(forum_prefixes.id)),
      db
        .select()
        .from(forum_prefix_aliases)
        .where(inArray(forum_prefix_aliases.prefixId, ids)),
    ]);
    const byId = new Map(rows.map(row => [row.id, row]));
    const own = new Set(
      (await prefixesForRoles(c, rows)).map(prefix => prefix.id),
    );
    const isModerator = async (forumId: number) =>
      await canEditTopicsIn(
        c,
        await resolveContentRowContainer(c, db, topicContent.definition, {
          forum: forumId,
        }),
      );

    return c.json(
      {
        forums: await Promise.all(
          forums.map(async ({ id, ids: listed, required }) => {
            const offered = listed.filter(item => byId.has(item));
            const isRestricted = offered.some(item => !own.has(item));
            const usable =
              isRestricted && !(c.get("user") && (await isModerator(id)))
                ? offered.filter(item => own.has(item))
                : offered;

            return { forumId: id, offered, required, usable };
          }),
        ),
        prefixes: rows.map(({ color, icon, id, name, slug }) => ({
          aliases: aliases.flatMap(alias =>
            alias.prefixId === id ? [alias.slug] : [],
          ),
          color,
          icon,
          id,
          name,
          slug,
        })),
      },
      200,
    );
  },
});

const loadTopic = async (c: Context, id: number) => {
  const topics = topicContent.table;
  const [topic] = await c
    .get("db")
    .select({ prefix: topics.prefix, version: topics.version })
    .from(topics)
    .where(eq(topics.id, id))
    .limit(1);
  if (
    !topic ||
    !(await createContentAccess(c).canRecord(topicContent, id, "read"))
  ) {
    throw new HTTPException(404, { message: "Topic not found." });
  }

  return topic;
};

const labelOf = async (c: Context, prefix: null | number) =>
  (await loadPrefixLabels(c.get("db"), [prefix])).get(prefix ?? 0) ?? null;

/** A topic's prefix, ready for its badge. */
export const topicPrefixRoute = buildRoute({
  route: {
    method: "get",
    path: "/topics/{id}/prefix",
    description: "A topic's prefix with its name, icon and color, or null",
    request: { params: zodParams },
    responses: {
      200: json(zodTopicPrefix, "The topic's prefix"),
      404: { description: "No topic the viewer may see" },
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    setPageCacheTags(c, [PREFIXES_CACHE_TAG]);
    const { prefix } = await loadTopic(c, id);

    return c.json({ prefix: await labelOf(c, prefix) }, 200);
  },
});

/**
 * Sets or removes a topic's prefix without opening its editor, through the
 * same write an edit takes: who may do it, the forum's prefixes, the revision,
 * the timeline and the `updated` event are all decided there.
 */
export const updateTopicPrefixRoute = buildRoute({
  rateLimit: "contentWrite",
  route: {
    method: "put",
    path: "/topics/{id}/prefix",
    description: "Set or remove a topic's prefix, as someone who may edit it",
    request: {
      params: zodParams,
      body: {
        content: {
          "application/json": {
            schema: z.object({
              prefix: z.number().int().positive().nullable(),
            }),
          },
        },
        required: true,
      },
    },
    responses: {
      200: json(
        zodTopicPrefix.extend({
          /** The change waits for a moderator; the topic is unchanged. */
          waiting: z.boolean(),
        }),
        "The topic's prefix now",
      ),
      400: { description: "Not a prefix this topic can have" },
      401: { description: "Not signed in" },
      403: { description: "Not allowed to edit this topic" },
      404: { description: "No topic the viewer may see" },
      409: { description: "Saved by someone else meanwhile" },
    },
  },
  handler: async c => {
    if (!c.get("user")) throw new HTTPException(401);
    const { id } = c.req.valid("param");
    const { prefix } = c.req.valid("json");
    const topic = await loadTopic(c, id);
    if (topic.prefix !== prefix) {
      try {
        await createContentPublicWriteService({
          c,
          model: topicContent,
          pluginId: manifest.id,
        }).update(id, { expectedVersion: topic.version, values: { prefix } });
      } catch (error) {
        return throwContentPublicWriteError(error, {
          action: "update",
          contentTypeId: topicRef.id,
          itemId: id,
        });
      }
    }
    const { prefix: saved } = await loadTopic(c, id);

    return c.json(
      { prefix: await labelOf(c, saved), waiting: saved !== prefix },
      200,
      PRIVATE,
    );
  },
});
