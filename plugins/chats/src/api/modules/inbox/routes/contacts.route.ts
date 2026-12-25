import { z } from "@hono/zod-openapi";
import { zodContentPublicPerson } from "@vitnode/api/content/public-person";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { loadContactState, searchContacts } from "@/api/lib/inbox-contacts";
import { requireViewer } from "@/api/lib/viewer";
import { zodContactState } from "@/contract/conversations";
import { zodText } from "@/contract/text";

export const contactsRoute = buildRoute({
  route: {
    method: "get",
    path: "/contacts",
    description:
      "Members the caller may write to or invite, by name. Without a search, the ones they follow",
    request: {
      query: z.object({
        conversationId: z.coerce.number().int().positive().optional(),
        purpose: z.enum(["direct", "group"]).default("direct"),
        search: zodText().trim().max(100).default(""),
      }),
    },
    responses: {
      ...REFUSALS,
      200: json(
        z.object({ people: z.array(zodContentPublicPerson) }),
        "At most 20 members",
      ),
    },
  },
  handler: async c =>
    c.json(
      {
        people: await searchContacts(
          c,
          await requireViewer(c),
          c.req.valid("query"),
        ),
      },
      200,
      PRIVATE,
    ),
});

export const contactStateRoute = buildRoute({
  route: {
    method: "get",
    path: "/contacts/{userId}",
    description:
      "Whether the caller can write to a member. `unavailable` never says why",
    request: {
      params: z.object({ userId: z.coerce.number().int().positive() }),
    },
    responses: { ...REFUSALS, 200: json(zodContactState, "The answer") },
  },
  handler: async c =>
    c.json(
      await loadContactState(
        c,
        await requireViewer(c),
        c.req.valid("param").userId,
      ),
      200,
      PRIVATE,
    ),
});
