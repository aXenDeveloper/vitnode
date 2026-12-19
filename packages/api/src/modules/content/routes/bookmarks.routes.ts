import type { Context } from "hono";

import { z } from "@hono/zod-openapi";

import type { ContentBookmarkPosition } from "@/content/server/bookmarks";

import { buildRoute } from "@/builders";
import { CONTENT_ACCESS_PRIVATE_HEADERS } from "@/content/access/server/http";
import {
  CONTENT_BOOKMARKS_MAX,
  CONTENT_BOOKMARKS_PAGE_DEFAULT,
  CONTENT_BOOKMARKS_PAGE_MAX,
  CONTENT_BOOKMARKS_STATE_MAX_IDS,
  zodContentBookmarkItemId,
  zodContentBookmarkSaved,
  zodContentBookmarksPage,
  zodContentBookmarkState,
  zodContentBookmarkTypeId,
} from "@/content/bookmarks";
import {
  CONTENT_ID_KEY_LENGTH,
  CONTENT_LOCALE_MAX_LENGTH,
} from "@/content/const";
import { contentIdKey, parseContentId } from "@/content/ids";
import { contentRoutingLocale } from "@/content/public-url";
import {
  bookmarkableContentModel,
  bookmarkableContentModels,
  contentBookmarkTypes,
  resolveContentBookmarkCards,
} from "@/content/server/bookmark-cards";
import { collectContentBookmarkPage } from "@/content/server/bookmark-page";
import {
  countMemberBookmarks,
  listContentBookmarkRows,
  readContentBookmarks,
  removeContentBookmark,
  saveContentBookmark,
} from "@/content/server/bookmarks";
import { contentLocaleRouting } from "@/content/server/locale-routing";
import { contentDefinitionOf } from "@/content/server/model";
import { readablePublicContentIds } from "@/content/server/reaction-target";
import { TIMESTAMP_TEXT } from "@/content/server/thread";
import {
  contentBookmarkRemovedEvent,
  contentBookmarkSavedEvent,
} from "@/events/content-bookmarks";
import {
  openSecret,
  sealSecret,
  SecretBoxError,
} from "@/lib/crypto/secret-box";
import { requireSignedInUser } from "@/modules/users/passkeys/lib/failure";

const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});

const zodError = <T extends string>(code: T) =>
  z.object({ error: z.literal(code) });

/** The locale the page shows records in, when this install serves it. */
const zodLocale = z.string().min(1).max(CONTENT_LOCALE_MAX_LENGTH).optional();

const knownLocale = (c: Context, locale: string | undefined) =>
  locale === undefined
    ? undefined
    : contentRoutingLocale(contentLocaleRouting(c), locale);

/**
 * The cursor of a bookmarks page: the last bookmark inspected, sealed with
 * the server's key and bound to the member. It carries no readable record
 * id, and another member's or a tampered cursor does not open.
 */
const cursorPurpose = (userId: number) => `content-bookmarks:${userId}`;

const sealCursor = async (
  c: Context,
  userId: number,
  position: ContentBookmarkPosition,
): Promise<string> =>
  await sealSecret(
    c,
    cursorPurpose(userId),
    JSON.stringify([
      position.createdAt,
      position.contentTypeId,
      position.itemId,
    ]),
  );

const openCursor = async (
  c: Context,
  userId: number,
  cursor: string,
): Promise<ContentBookmarkPosition | null> => {
  try {
    const value: unknown = JSON.parse(
      await openSecret(c, cursorPurpose(userId), cursor),
    );
    if (
      Array.isArray(value) &&
      value.length === 3 &&
      typeof value[0] === "string" &&
      TIMESTAMP_TEXT.test(value[0]) &&
      typeof value[1] === "string" &&
      typeof value[2] === "string"
    ) {
      return { contentTypeId: value[1], createdAt: value[0], itemId: value[2] };
    }
  } catch (error) {
    if (!(error instanceof SecretBoxError) && !(error instanceof SyntaxError)) {
      throw error;
    }
  }

  return null;
};

export const contentBookmarksListRoute = buildRoute({
  route: {
    method: "get",
    path: "/bookmarks",
    description: `The signed-in member's bookmarks, newest saved first, as cards resolved for them: only records they can read right now, in \`locale\`. A page holds up to \`first\` cards (default ${CONTENT_BOOKMARKS_PAGE_DEFAULT}) and may hold fewer, even none, while \`hasNextPage\` is \`true\`: unreadable saves are skipped, never counted. \`types\` lists the content types that can be bookmarked`,
    request: {
      query: z.object({
        cursor: z
          .string()
          .max(512)
          .regex(/^[\w.-]+$/)
          .optional(),
        first: z.coerce
          .number()
          .int()
          .min(1)
          .max(CONTENT_BOOKMARKS_PAGE_MAX)
          .optional(),
        locale: zodLocale,
        type: zodContentBookmarkTypeId.optional(),
      }),
    },
    responses: {
      200: json(zodContentBookmarksPage, "A page of bookmarks"),
      400: json(
        zodError("invalid_cursor"),
        "A cursor this member was not given",
      ),
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const query = c.req.valid("query");
    const first = query.first ?? CONTENT_BOOKMARKS_PAGE_DEFAULT;
    const types = contentBookmarkTypes(c);
    const contentTypeIds =
      query.type === undefined
        ? bookmarkableContentModels(c).map(
            entry => contentDefinitionOf(entry.model).id,
          )
        : types.some(type => type.contentTypeId === query.type)
          ? [query.type]
          : [];

    let position: ContentBookmarkPosition | null = null;
    if (query.cursor) {
      position = await openCursor(c, user.id, query.cursor);
      if (!position) {
        return c.json(
          { error: "invalid_cursor" as const },
          400,
          CONTENT_ACCESS_PRIVATE_HEADERS,
        );
      }
    }

    const locale = knownLocale(c, query.locale);
    const { cards: edges, next } = await collectContentBookmarkPage({
      after: position,
      first,
      read: async (after, limit) =>
        await listContentBookmarkRows(c.get("db"), {
          after,
          contentTypeIds,
          limit,
          userId: user.id,
        }),
      // One read per content type for the whole batch, never per card.
      resolve: async rows =>
        await resolveContentBookmarkCards(c, rows, { locale }),
    });

    return c.json(
      {
        edges,
        pageInfo: {
          endCursor: next ? await sealCursor(c, user.id, next) : null,
          hasNextPage: next !== null,
        },
        types,
      },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});

const ITEM_IDS = new RegExp(
  `^[^,]{1,${CONTENT_ID_KEY_LENGTH}}(,[^,]{1,${CONTENT_ID_KEY_LENGTH}}){0,${CONTENT_BOOKMARKS_STATE_MAX_IDS - 1}}$`,
);

export const contentBookmarksStateRoute = buildRoute({
  route: {
    method: "get",
    path: "/bookmarks/state",
    description: `Which of up to ${CONTENT_BOOKMARKS_STATE_MAX_IDS} records of one content type the signed-in member saved. Reads only their own bookmarks, never the records: one query for a whole page of cards`,
    request: {
      query: z.object({
        contentTypeId: zodContentBookmarkTypeId,
        ids: z.string().regex(ITEM_IDS).openapi({ example: "12,13,14" }),
      }),
    },
    responses: {
      200: json(zodContentBookmarkState, "The saved ids among those asked"),
      400: {
        description: `\`ids\` is not a list of up to ${CONTENT_BOOKMARKS_STATE_MAX_IDS} ids`,
      },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const query = c.req.valid("query");
    const entry = bookmarkableContentModel(c, query.contentTypeId);
    if (!entry) {
      return c.json({ items: [] }, 200, CONTENT_ACCESS_PRIVATE_HEADERS);
    }

    const definition = contentDefinitionOf(entry.model);
    const ids = query.ids.split(",").flatMap(raw => {
      const id = parseContentId(definition.idStrategy, raw.trim());

      return id === null ? [] : [id];
    });
    const saved = await readContentBookmarks(c.get("db"), {
      contentTypeId: definition.id,
      itemIds: ids,
      userId: user.id,
    });

    return c.json(
      {
        items: [...saved].map(([id, savedAt]) => ({ id, savedAt })),
      },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});

export const contentBookmarkSaveRoute = buildRoute({
  route: {
    method: "put",
    path: "/bookmarks",
    description: `Bookmark a record the signed-in member can read, privately. Idempotent: saving again keeps the first save's time. Never follows, notifies or counts toward anything public. A missing, unpublished, hidden or unreadable record is the same \`404\`. A member keeps at most ${CONTENT_BOOKMARKS_MAX} bookmarks`,
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              contentTypeId: zodContentBookmarkTypeId,
              itemId: zodContentBookmarkItemId,
              /** The locale the page shows the record in; a localized record must be readable there. */
              locale: zodLocale,
            }),
          },
        },
      },
    },
    responses: {
      200: json(zodContentBookmarkSaved, "Saved"),
      401: { description: "Not signed in" },
      404: json(zodError("unavailable"), "Nothing the member can bookmark"),
      409: json(
        zodError("limit_reached"),
        `The member already keeps ${CONTENT_BOOKMARKS_MAX} bookmarks`,
      ),
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const body = c.req.valid("json");
    const unavailable = () =>
      c.json(
        { error: "unavailable" as const },
        404,
        CONTENT_ACCESS_PRIVATE_HEADERS,
      );
    const entry = bookmarkableContentModel(c, body.contentTypeId);
    if (!entry) return unavailable();
    const definition = contentDefinitionOf(entry.model);
    const itemId = parseContentId(definition.idStrategy, body.itemId);
    if (itemId === null) return unavailable();

    // Read the way a reader reads it, so a draft, a hidden record or one in
    // a forum or category the member cannot open answers exactly like a
    // record that does not exist.
    const readable = await readablePublicContentIds(
      c,
      entry.model,
      [itemId],
      knownLocale(c, body.locale),
    );
    if (!readable.has(contentIdKey(itemId))) return unavailable();

    const key = {
      contentTypeId: definition.id,
      itemId,
      userId: user.id,
    };
    const existing = await readContentBookmarks(c.get("db"), {
      ...key,
      itemIds: [itemId],
    });
    if (
      existing.size === 0 &&
      (await countMemberBookmarks(c.get("db"), user.id)) >=
        CONTENT_BOOKMARKS_MAX
    ) {
      return c.json(
        { error: "limit_reached" as const },
        409,
        CONTENT_ACCESS_PRIVATE_HEADERS,
      );
    }

    const { created, savedAt } = await saveContentBookmark(c.get("db"), key);
    if (created) {
      await c.get("events").emit(contentBookmarkSavedEvent, {
        contentTypeId: definition.id,
        itemId: contentIdKey(itemId),
        userId: user.id,
      });
    }

    return c.json(
      { saved: true as const, savedAt },
      200,
      CONTENT_ACCESS_PRIVATE_HEADERS,
    );
  },
});

export const contentBookmarkRemoveRoute = buildRoute({
  route: {
    method: "delete",
    path: "/bookmarks",
    description:
      "Remove one of the signed-in member's bookmarks. Idempotent, and works after the member lost access or the content type was uninstalled: it never reads the record, so it says nothing about whether the record exists",
    request: {
      query: z.object({
        contentTypeId: zodContentBookmarkTypeId,
        itemId: z.string().trim().min(1).max(CONTENT_ID_KEY_LENGTH),
      }),
    },
    responses: {
      204: { description: "Not bookmarked" },
      401: { description: "Not signed in" },
    },
  },
  handler: async c => {
    const user = requireSignedInUser(c.get("user"));
    const query = c.req.valid("query");
    const entry = bookmarkableContentModel(c, query.contentTypeId);
    // A registered type normalises the id (`007` is serial `7`); a stale row
    // of an uninstalled type is matched by the key exactly as stored.
    const itemId = entry
      ? parseContentId(
          contentDefinitionOf(entry.model).idStrategy,
          query.itemId,
        )
      : query.itemId;
    if (itemId === null) {
      return c.body(null, 204, CONTENT_ACCESS_PRIVATE_HEADERS);
    }

    const removed = await removeContentBookmark(c.get("db"), {
      contentTypeId: query.contentTypeId,
      itemId,
      userId: user.id,
    });
    if (removed) {
      await c.get("events").emit(contentBookmarkRemovedEvent, {
        contentTypeId: query.contentTypeId,
        itemId: contentIdKey(itemId),
        userId: user.id,
      });
    }

    return c.body(null, 204, CONTENT_ACCESS_PRIVATE_HEADERS);
  },
});
