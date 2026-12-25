import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import { loadAccess } from "@/api/lib/access";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { loadChanges, loadHistory } from "@/api/lib/history";
import { loadPins, loadShared, searchMessages } from "@/api/lib/message-search";
import { loadPeople } from "@/api/lib/people";
import { toMessages } from "@/api/lib/serialize";
import { requireViewer } from "@/api/lib/viewer";
import {
  zodChatFile,
  zodMessage,
  zodMessageChanges,
  zodMessagePage,
  zodPeople,
  zodSearchResult,
} from "@/contract/messages";
import { zodText } from "@/contract/text";
import { MESSAGES_PAGE_MAX, MESSAGES_PAGE_SIZE } from "@/contract/values";

const zodParams = z.object({
  conversationId: z.coerce.number().int().positive(),
});
const zodSequence = z.coerce.number().int().min(0).max(2_147_483_647);
const zodCursor = z.string().max(20).optional();

export const historyRoute = buildRoute({
  route: {
    method: "get",
    path: "/{conversationId}",
    description:
      "A page of messages, oldest first: the newest ones, or before, after or around a sequence",
    request: {
      params: zodParams,
      query: z
        .object({
          after: zodSequence.optional(),
          around: zodSequence.optional(),
          before: zodSequence.optional(),
          limit: z.coerce
            .number()
            .int()
            .min(1)
            .max(MESSAGES_PAGE_MAX)
            .default(MESSAGES_PAGE_SIZE),
        })
        .refine(
          ({ after, around, before }) =>
            [after, around, before].filter(value => value !== undefined)
              .length <= 1,
          { message: "Pass only one of after, around and before" },
        ),
    },
    responses: { ...REFUSALS, 200: json(zodMessagePage, "The page") },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const access = await loadAccess(c, db, {
      conversationId: c.req.valid("param").conversationId,
      viewer,
    });
    const { hasAfter, hasBefore, rows } = await loadHistory(
      db,
      access,
      c.req.valid("query"),
    );

    return c.json(
      {
        ...(await toMessages(c, db, access, rows)),
        hasAfter,
        hasBefore,
        mutation: access.conversation.mutation,
      },
      200,
      PRIVATE,
    );
  },
});

export const changesRoute = buildRoute({
  route: {
    method: "get",
    path: "/{conversationId}/changes",
    description: "What changed since a page was read, after its `mutation`",
    request: {
      params: zodParams,
      query: z.object({
        /** The oldest and newest message the browser shows or quotes. */
        from: zodSequence,
        since: zodSequence,
        to: zodSequence,
      }),
    },
    responses: { ...REFUSALS, 200: json(zodMessageChanges, "The changes") },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const access = await loadAccess(c, db, {
      conversationId: c.req.valid("param").conversationId,
      viewer,
    });
    const { rows, ...changes } = await loadChanges(
      db,
      access,
      c.req.valid("query"),
    );

    return c.json(
      { ...(await toMessages(c, db, access, rows)), ...changes },
      200,
      PRIVATE,
    );
  },
});

export const searchRoute = buildRoute({
  route: {
    method: "get",
    path: "/{conversationId}/search",
    description: "Find messages by their words. Spoilers are never found",
    request: {
      params: zodParams,
      query: z.object({ cursor: zodCursor, q: zodText().trim().max(200) }),
    },
    responses: {
      ...REFUSALS,
      200: json(
        z.object({
          nextCursor: z.string().nullable(),
          people: zodPeople,
          results: z.array(zodSearchResult),
        }),
        "Newest first",
      ),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const access = await loadAccess(c, db, {
      conversationId: c.req.valid("param").conversationId,
      viewer,
    });
    const page = await searchMessages(db, access, c.req.valid("query"));
    const people = await loadPeople(
      c,
      page.results.map(result => result.senderId),
    );

    return c.json({ ...page, people }, 200, PRIVATE);
  },
});

export const pinsRoute = buildRoute({
  route: {
    method: "get",
    path: "/{conversationId}/pins",
    description: "Pinned messages the caller can see, the latest pin first",
    request: { params: zodParams },
    responses: {
      ...REFUSALS,
      200: json(
        z.object({ messages: z.array(zodMessage), people: zodPeople }),
        "The pins",
      ),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const access = await loadAccess(c, db, {
      conversationId: c.req.valid("param").conversationId,
      viewer,
    });

    return c.json(
      await toMessages(c, db, access, await loadPins(db, access)),
      200,
      PRIVATE,
    );
  },
});

export const sharedRoute = buildRoute({
  route: {
    method: "get",
    path: "/{conversationId}/shared",
    description: "Images, files or links sent here, newest first",
    request: {
      params: zodParams,
      query: z.object({
        cursor: zodCursor,
        kind: z.enum(["image", "file", "link"]),
      }),
    },
    responses: {
      ...REFUSALS,
      200: json(
        z.object({
          items: z.array(
            z.object({
              createdAt: z.string(),
              file: zodChatFile.nullable(),
              messageId: z.number().int(),
              senderId: z.number().int().nullable(),
              sequence: z.number().int(),
              url: z.string().nullable(),
            }),
          ),
          nextCursor: z.string().nullable(),
          people: zodPeople,
        }),
        "One page",
      ),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const access = await loadAccess(c, db, {
      conversationId: c.req.valid("param").conversationId,
      viewer,
    });
    const page = await loadShared(db, access, c.req.valid("query"));
    const people = await loadPeople(
      c,
      page.items.map(item => item.senderId),
    );

    return c.json({ ...page, people }, 200, PRIVATE);
  },
});
