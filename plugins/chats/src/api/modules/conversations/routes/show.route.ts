import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import { loadAccess } from "@/api/lib/access";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { zodIdParam } from "@/api/lib/params";
import { loadPeople } from "@/api/lib/people";
import { loadMembersPage, readConversation } from "@/api/lib/serialize";
import { requireViewer } from "@/api/lib/viewer";
import { zodConversation, zodMember } from "@/contract/conversations";
import { zodPeople } from "@/contract/messages";

export const showConversationRoute = buildRoute({
  route: {
    method: "get",
    path: "/{id}",
    description:
      "One conversation the caller is in, with what they may do there",
    request: { params: zodIdParam },
    responses: { ...REFUSALS, 200: json(zodConversation, "The conversation") },
  },
  handler: async c =>
    c.json(
      await readConversation(
        c,
        await requireViewer(c),
        c.req.valid("param").id,
      ),
      200,
      PRIVATE,
    ),
});

export const conversationMembersRoute = buildRoute({
  route: {
    method: "get",
    path: "/{id}/members",
    description:
      "Members, the owner and admins first. Always empty for the global chat",
    request: {
      params: zodIdParam,
      query: z.object({ cursor: z.string().max(32).optional() }),
    },
    responses: {
      ...REFUSALS,
      200: json(
        z.object({
          members: z.array(zodMember),
          nextCursor: z.string().nullable(),
          people: zodPeople,
        }),
        "One page of members",
      ),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const db = c.get("db");
    const { conversation } = await loadAccess(c, db, {
      conversationId: c.req.valid("param").id,
      viewer,
    });
    const page = await loadMembersPage(
      db,
      conversation,
      c.req.valid("query").cursor,
    );
    const people = await loadPeople(
      c,
      page.members.map(member => member.userId),
    );

    return c.json({ ...page, people }, 200, PRIVATE);
  },
});
