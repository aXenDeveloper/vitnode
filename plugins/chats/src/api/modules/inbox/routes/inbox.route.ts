import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { loadBadge } from "@/api/lib/inbox-badge";
import { loadInvites } from "@/api/lib/inbox-invites";
import { loadInboxRows } from "@/api/lib/inbox-query";
import { loadPeople } from "@/api/lib/people";
import { toSummaries } from "@/api/lib/serialize";
import { requireViewer } from "@/api/lib/viewer";
import {
  zodBadge,
  zodInboxFilter,
  zodInboxPage,
} from "@/contract/conversations";
import { zodText } from "@/contract/text";

export const inboxRoute = buildRoute({
  route: {
    method: "get",
    path: "/",
    description:
      "The caller's conversations, pinned first. The site's global chat is not one of them",
    request: {
      query: z.object({
        cursor: z.string().max(64).optional(),
        filter: zodInboxFilter.default("all"),
        search: zodText().trim().max(100).optional(),
      }),
    },
    responses: { ...REFUSALS, 200: json(zodInboxPage, "One page") },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const query = c.req.valid("query");
    const withInvites = query.filter === "requests" && !query.cursor;
    const [{ nextCursor, rows }, invites] = await Promise.all([
      loadInboxRows(db, viewer.id, query),
      withInvites ? loadInvites(c, db, viewer.id) : [],
    ]);
    const [{ conversations, people }, inviters] = await Promise.all([
      toSummaries(c, db, viewer, rows),
      loadPeople(
        c,
        invites.map(invite => invite.inviterId),
      ),
    ]);

    return c.json(
      {
        conversations,
        invites,
        nextCursor,
        people: { ...people, ...inviters },
      },
      200,
      PRIVATE,
    );
  },
});

export const badgeRoute = buildRoute({
  route: {
    method: "get",
    path: "/badge",
    description: "The unread numbers next to Messages",
    responses: { ...REFUSALS, 200: json(zodBadge, "The numbers") },
  },
  handler: async c =>
    c.json(await loadBadge(c, await requireViewer(c)), 200, PRIVATE),
});
