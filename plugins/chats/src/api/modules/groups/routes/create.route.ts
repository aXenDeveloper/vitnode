import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import { chatsConversationCreatedEvent } from "@/api/event-definitions";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { announceInvites } from "@/api/lib/group-announce";
import { createGroup } from "@/api/lib/group-create";
import { zodGroupDescription, zodGroupName } from "@/api/lib/group-details";
import { MAX_INVITES_AT_ONCE } from "@/api/lib/group-invites";
import { publishAccount } from "@/api/lib/publish";
import { readConversation } from "@/api/lib/serialize";
import { requireViewer } from "@/api/lib/viewer";
import { zodConversation } from "@/contract/conversations";
import { zodText } from "@/contract/text";

export const createGroupRoute = buildRoute({
  route: {
    method: "post",
    path: "/",
    description:
      "Create a group and invite members. The same `clientId` returns the group it made before",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              clientId: zodText().min(8).max(64),
              description: zodGroupDescription.nullish(),
              memberIds: z
                .array(z.number().int().positive())
                .max(MAX_INVITES_AT_ONCE)
                .default([]),
              name: zodGroupName,
              shareHistory: z.boolean().default(false),
            }),
          },
        },
      },
    },
    responses: {
      ...REFUSALS,
      201: json(zodConversation, "The group, with the caller as its owner"),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { conversationId, invites, isNew } = await createGroup(
      c,
      viewer,
      c.req.valid("json"),
    );
    if (isNew) {
      publishAccount(c, [viewer.id]);
      await c.get("events").emit(chatsConversationCreatedEvent, {
        conversationId,
        isRequest: false,
        kind: "group",
        startedById: viewer.id,
      });
    }
    if (invites) await announceInvites(c, viewer.id, invites);

    return c.json(
      await readConversation(c, viewer, conversationId),
      201,
      PRIVATE,
    );
  },
});
