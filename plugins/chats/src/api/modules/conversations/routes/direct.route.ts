import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/api/builders";
import { loadAccess } from "@/api/lib/access";
import {
  acceptRequest,
  closeDirect,
  declineRequest,
  reopenDirect,
  sendDirect,
} from "@/api/lib/direct";
import { announceDirect, announceEnded } from "@/api/lib/direct-announce";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { zodIdParam } from "@/api/lib/params";
import { announceMessage } from "@/api/lib/send";
import {
  readConversation,
  toConversation,
  toMessages,
} from "@/api/lib/serialize";
import { requireViewer } from "@/api/lib/viewer";
import { zodConversation } from "@/contract/conversations";
import { zodMessage, zodSendMessage } from "@/contract/messages";

export const startDirectRoute = buildRoute({
  route: {
    method: "post",
    path: "/direct",
    description:
      "Write to a member. Starts the pair's one conversation, or a message request, when there is none",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              message: zodSendMessage,
              userId: z.number().int().positive(),
            }),
          },
        },
      },
    },
    responses: {
      ...REFUSALS,
      201: json(
        z.object({ conversation: zodConversation, message: zodMessage }),
        "The conversation with the message in it",
      ),
    },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { isNew, outcome, row } = await sendDirect(
      c,
      viewer,
      c.req.valid("json"),
    );
    if (isNew) {
      await announceDirect(c, viewer.id, outcome);
      await announceMessage(c, "direct", row);
    }
    const db = c.get("db");
    const access = await loadAccess(c, db, {
      conversationId: outcome.conversationId,
      viewer,
    });
    const [conversation, { messages }] = await Promise.all([
      toConversation(c, access),
      toMessages(c, db, access, [row]),
    ]);

    return c.json({ conversation, message: messages[0] }, 201, PRIVATE);
  },
});

const answers = {
  ...REFUSALS,
  200: json(zodConversation, "The conversation after it"),
};

export const acceptRequestRoute = buildRoute({
  route: {
    method: "post",
    path: "/{id}/accept",
    description: "Accept a message request",
    request: { params: zodIdParam },
    responses: answers,
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { id } = c.req.valid("param");
    await announceDirect(c, viewer.id, await acceptRequest(c, viewer, id));

    return c.json(await readConversation(c, viewer, id), 200, PRIVATE);
  },
});

export const declineRequestRoute = buildRoute({
  route: {
    method: "post",
    path: "/{id}/decline",
    description: "Turn a message request down. Its sender is not told",
    request: { params: zodIdParam },
    responses: answers,
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { id } = c.req.valid("param");
    await declineRequest(c, viewer, id);
    await announceEnded(c, [viewer.id], id);

    return c.json(await readConversation(c, viewer, id), 200, PRIVATE);
  },
});

export const closeConversationRoute = buildRoute({
  route: {
    method: "post",
    path: "/{id}/close",
    description:
      "Close a direct conversation, or take back the caller's own request",
    request: { params: zodIdParam },
    responses: answers,
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { id } = c.req.valid("param");
    const { peerId } = await closeDirect(c, viewer, id);
    await announceEnded(c, [viewer.id, peerId], id);

    return c.json(await readConversation(c, viewer, id), 200, PRIVATE);
  },
});

export const reopenConversationRoute = buildRoute({
  route: {
    method: "post",
    path: "/{id}/reopen",
    description: "Open a closed direct conversation again",
    request: { params: zodIdParam },
    responses: answers,
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { id } = c.req.valid("param");
    await announceDirect(c, viewer.id, await reopenDirect(c, viewer, id));

    return c.json(await readConversation(c, viewer, id), 200, PRIVATE);
  },
});
