import type { Context } from "hono";

import { z } from "@hono/zod-openapi";

import type { ContentId } from "@/content/ids";

import { buildRoute } from "@/builders";
import { CONTENT_ACCESS_PRIVATE_HEADERS } from "@/content/access/server/http";
import {
  CONTENT_ID_KEY_LENGTH,
  CONTENT_LOCALE_MAX_LENGTH,
} from "@/content/const";
import { contentIdKey, parseContentId } from "@/content/ids";
import { contentDefinitionOf, findContentModel } from "@/content/server/model";
import { readablePublicContentIds } from "@/content/server/reaction-target";
import {
  CONTENT_VIEW_REPEAT_WINDOW_SECONDS,
  contentViewerKeyOf,
  isUncountedViewRequest,
} from "@/content/server/view-tracking";
import {
  incrementContentViews,
  readContentViewCounts,
} from "@/content/server/views";
import { cacheStore } from "@/lib/cache";

/** The most records one `GET /views` answers. */
export const CONTENT_VIEWS_MAX_IDS = 100;

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

/** The registered model of a content type with `views`, or `undefined`. */
const viewsModelOf = (c: Context, contentTypeId: string) => {
  const entry = findContentModel(
    c.get("core")?.contentModels ?? [],
    contentTypeId,
  );

  return entry && contentDefinitionOf(entry.model).views.enabled
    ? entry.model
    : undefined;
};

const zodContentTypeId = z.string().trim().min(1).max(100);
/** The locale the page read the records in; only localized types use it. */
const zodLocale = z.string().min(1).max(CONTENT_LOCALE_MAX_LENGTH).optional();

export const contentViewRecordRoute = buildRoute({
  termsAcceptance: "exempt",
  route: {
    method: "post",
    path: "/views",
    description: `Counts one view of a record of a content type with \`views\`, guests included, and answers its count. Repeats from the same reader within ${CONTENT_VIEW_REPEAT_WINDOW_SECONDS / 60} minutes, bots, prefetches and records the reader may not read are not counted`,
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              contentTypeId: zodContentTypeId,
              itemId: z.union([
                z.string().trim().min(1).max(CONTENT_ID_KEY_LENGTH),
                z.number().int().positive(),
              ]),
              locale: zodLocale,
            }),
          },
        },
      },
    },
    responses: {
      200: json(
        z.object({
          counted: z.boolean(),
          /** The count after this view; `0` for a record that cannot be read. */
          viewCount: z.number().int().nonnegative(),
        }),
        "Whether the view counted, and the record's view count",
      ),
    },
  },
  handler: async c => {
    const body = c.req.valid("json");
    const notCounted = { counted: false, viewCount: 0 };
    const model = viewsModelOf(c, body.contentTypeId);
    const definition = model ? contentDefinitionOf(model) : undefined;
    const itemId = definition
      ? parseContentId(definition.idStrategy, body.itemId)
      : null;
    if (!model || !definition || itemId === null) {
      return c.json(notCounted, 200, CONTENT_ACCESS_PRIVATE_HEADERS);
    }

    const readable = await readablePublicContentIds(
      c,
      model,
      [itemId],
      body.locale,
    );
    if (!readable.has(contentIdKey(itemId))) {
      return c.json(notCounted, 200, CONTENT_ACCESS_PRIVATE_HEADERS);
    }

    const record = { contentTypeId: definition.id, itemId };
    const readCount = async () =>
      (await readContentViewCounts(c.get("db"), {
        contentTypeId: definition.id,
        itemIds: [itemId],
      }).then(counts => counts.get(contentIdKey(itemId)))) ?? 0;

    if (
      isUncountedViewRequest({
        purpose: c.req.header("sec-purpose") ?? c.req.header("purpose"),
        userAgent: c.req.header("user-agent"),
      }) ||
      !(await cacheStore(c).acquireLock(
        `content-view:${definition.id}:${contentIdKey(itemId)}:${contentViewerKeyOf(c)}`,
        CONTENT_VIEW_REPEAT_WINDOW_SECONDS,
      ))
    ) {
      return c.json(
        { counted: false, viewCount: await readCount() },
        200,
        CONTENT_ACCESS_PRIVATE_HEADERS,
      );
    }

    const viewCount = await incrementContentViews(c.get("db"), record);
    // The same view ranks the record in search, so a page sends one beacon.
    if (definition.search.enabled) {
      const search = c.get("search");
      const key = contentIdKey(itemId);
      if (await search.isListed(definition.id, key)) {
        await search.recordPopularity({
          itemId: key,
          itemType: definition.id,
          signal: "view",
        });
      }
    }

    return c.json(
      { counted: true, viewCount },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});

const ITEM_IDS = new RegExp(
  `^[^,]{1,${CONTENT_ID_KEY_LENGTH}}(,[^,]{1,${CONTENT_ID_KEY_LENGTH}}){0,${CONTENT_VIEWS_MAX_IDS - 1}}$`,
);

export const contentViewCountsRoute = buildRoute({
  route: {
    method: "get",
    path: "/views",
    description: `View counts of up to ${CONTENT_VIEWS_MAX_IDS} records of one content type with \`views\`. A record the reader may not read, or of a type without \`views\`, is left out`,
    request: {
      query: z.object({
        contentTypeId: zodContentTypeId,
        ids: z.string().regex(ITEM_IDS).openapi({ example: "12,13,14" }),
        locale: zodLocale,
      }),
    },
    responses: {
      200: json(
        z.object({
          items: z.array(
            z.object({
              id: z.string(),
              viewCount: z.number().int().nonnegative(),
            }),
          ),
        }),
        "View counts, in the order asked",
      ),
      400: {
        description: `\`ids\` is not a list of up to ${CONTENT_VIEWS_MAX_IDS} ids`,
      },
    },
  },
  handler: async c => {
    const query = c.req.valid("query");
    const model = viewsModelOf(c, query.contentTypeId);
    if (!model) {
      return c.json({ items: [] }, 200, CONTENT_ACCESS_PRIVATE_HEADERS);
    }

    const definition = contentDefinitionOf(model);
    const ids = [
      ...new Map(
        query.ids.split(",").flatMap(raw => {
          const id = parseContentId(definition.idStrategy, raw.trim());

          return id === null ? [] : [[contentIdKey(id), id] as const];
        }),
      ).values(),
    ] as ContentId[];
    const readable = await readablePublicContentIds(
      c,
      model,
      ids,
      query.locale,
    );
    const visible = ids.filter(id => readable.has(contentIdKey(id)));
    const counts = await readContentViewCounts(c.get("db"), {
      contentTypeId: definition.id,
      itemIds: visible,
    });

    return c.json(
      {
        items: visible.map(id => ({
          id: contentIdKey(id),
          viewCount: counts.get(contentIdKey(id)) ?? 0,
        })),
      },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});
