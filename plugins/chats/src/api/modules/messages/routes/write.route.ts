import type { Context } from "hono";

import { z } from "@hono/zod-openapi";

import type { MessageRow } from "@/api/lib/message-row";
import type { Actor } from "@/api/lib/viewer";
import type { ChatMessage } from "@/contract/messages";

import { buildRoute } from "@/api/builders";
import { loadAccess } from "@/api/lib/access";
import { json, PRIVATE, refuse, REFUSALS } from "@/api/lib/errors";
import { forwardMessage } from "@/api/lib/forward";
import {
  deleteMessage,
  editMessage,
  hideMessage,
  setPinned,
  setReaction,
} from "@/api/lib/message-changes";
import { sendMessage } from "@/api/lib/send";
import { toMessages } from "@/api/lib/serialize";
import { requireViewer } from "@/api/lib/viewer";
import {
  zodBody,
  zodMessage,
  zodReaction,
  zodSendMessage,
} from "@/contract/messages";
import { zodText } from "@/contract/text";

const zodId = z.coerce.number().int().positive();
const zodParams = z.object({ conversationId: zodId });
const zodMessageParams = z.object({ conversationId: zodId, messageId: zodId });

const body = <Schema extends z.ZodType>(schema: Schema) => ({
  required: true,
  content: { "application/json": { schema } },
});

/** A message as the member who just wrote it sees it. */
const present = async (
  c: Context,
  viewer: Actor,
  row: MessageRow,
): Promise<ChatMessage> => {
  const db = c.get("db");
  const access = await loadAccess(c, db, {
    conversationId: row.conversationId,
    viewer,
  });
  const { messages } = await toMessages(c, db, access, [row]);

  return messages[0] ?? refuse("not_found");
};

export const sendMessageRoute = buildRoute({
  route: {
    method: "post",
    path: "/{conversationId}",
    description:
      "Send a message. Repeating a `clientId` answers with the first one and sends nothing",
    request: { params: zodParams, body: body(zodSendMessage) },
    responses: { ...REFUSALS, 201: json(zodMessage, "The message") },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const row = await sendMessage(c, {
      conversationId: c.req.valid("param").conversationId,
      input: c.req.valid("json"),
      viewer,
    });

    return c.json(await present(c, viewer, row), 201, PRIVATE);
  },
});

export const editMessageRoute = buildRoute({
  route: {
    method: "patch",
    path: "/{conversationId}/{messageId}",
    description: "Change the caller's own message, from the version they saw",
    request: {
      params: zodMessageParams,
      body: body(
        z.object({ body: zodBody, version: z.number().int().positive() }),
      ),
    },
    responses: { ...REFUSALS, 200: json(zodMessage, "The message after it") },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const row = await editMessage(
      c,
      viewer,
      c.req.valid("param"),
      c.req.valid("json"),
    );

    return c.json(await present(c, viewer, row), 200, PRIVATE);
  },
});

export const deleteMessageRoute = buildRoute({
  route: {
    method: "delete",
    path: "/{conversationId}/{messageId}",
    description:
      "Hide a message for the caller (`me`), or delete it for everyone (`all`). Somebody else's needs a moderator and a reason",
    request: {
      params: zodMessageParams,
      // Not in the address: a moderator's reason would end up in access logs.
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              reason: zodText().trim().max(500).optional(),
              scope: z.enum(["me", "all"]),
            }),
          },
        },
      },
    },
    responses: { ...REFUSALS, 204: { description: "Gone" } },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const { reason, scope } = c.req.valid("json");
    if (scope === "me") await hideMessage(c, viewer, c.req.valid("param"));
    else await deleteMessage(c, viewer, c.req.valid("param"), reason);

    return c.body(null, 204, PRIVATE);
  },
});

const zodEmoji = z.object({ emoji: z.string().min(1).max(64) });
const reactionAnswers = {
  ...REFUSALS,
  200: json(
    z.object({ reactions: z.array(zodReaction) }),
    "The message's reactions after it",
  ),
};

export const addReactionRoute = buildRoute({
  route: {
    method: "put",
    path: "/{conversationId}/{messageId}/reactions",
    description: "React to a message with an emoji",
    request: { params: zodMessageParams, body: body(zodEmoji) },
    responses: reactionAnswers,
  },
  handler: async c => {
    const { emoji } = c.req.valid("json");
    const reactions = await setReaction(
      c,
      await requireViewer(c),
      c.req.valid("param"),
      { emoji, isOn: true },
    );

    return c.json({ reactions }, 200, PRIVATE);
  },
});

export const removeReactionRoute = buildRoute({
  route: {
    method: "delete",
    path: "/{conversationId}/{messageId}/reactions",
    description: "Take back a reaction",
    request: { params: zodMessageParams, body: body(zodEmoji) },
    responses: reactionAnswers,
  },
  handler: async c => {
    const { emoji } = c.req.valid("json");
    const reactions = await setReaction(
      c,
      await requireViewer(c),
      c.req.valid("param"),
      { emoji, isOn: false },
    );

    return c.json({ reactions }, 200, PRIVATE);
  },
});

export const pinRoute = buildRoute({
  route: {
    method: "put",
    path: "/{conversationId}/{messageId}/pin",
    description: "Pin a message for everyone here",
    request: { params: zodMessageParams },
    responses: { ...REFUSALS, 204: { description: "Pinned" } },
  },
  handler: async c => {
    await setPinned(c, await requireViewer(c), c.req.valid("param"), true);

    return c.body(null, 204, PRIVATE);
  },
});

export const unpinRoute = buildRoute({
  route: {
    method: "delete",
    path: "/{conversationId}/{messageId}/pin",
    description: "Unpin a message",
    request: { params: zodMessageParams },
    responses: { ...REFUSALS, 204: { description: "Not pinned" } },
  },
  handler: async c => {
    await setPinned(c, await requireViewer(c), c.req.valid("param"), false);

    return c.body(null, 204, PRIVATE);
  },
});

const zodConversationIds = z.array(z.number().int().positive());

export const forwardRoute = buildRoute({
  route: {
    method: "post",
    path: "/{conversationId}/{messageId}/forward",
    description:
      "Send a text-only copy to other conversations: the caller's own messages, or ones from the global chat",
    request: {
      params: zodMessageParams,
      body: body(
        z.object({
          // Room for the destination's id: both together are one `clientId`.
          clientId: zodText().min(8).max(48),
          conversationIds: zodConversationIds.min(1).max(5),
        }),
      ),
    },
    responses: {
      ...REFUSALS,
      200: json(
        z.object({ refused: zodConversationIds, sent: zodConversationIds }),
        "Where it went and where it did not",
      ),
    },
  },
  handler: async c =>
    c.json(
      await forwardMessage(
        c,
        await requireViewer(c),
        c.req.valid("param"),
        c.req.valid("json"),
      ),
      200,
      PRIVATE,
    ),
});
