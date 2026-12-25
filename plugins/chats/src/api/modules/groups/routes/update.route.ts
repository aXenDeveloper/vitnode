import { z } from "@hono/zod-openapi";

import type { SystemEvent } from "@/contract/messages";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS, refuse } from "@/api/lib/errors";
import {
  cleanGroupText,
  zodGroupDescription,
  zodGroupName,
} from "@/api/lib/group-details";
import {
  announceGroup,
  assertGroupRole,
  assertMayAct,
  loadGroup,
  touchGroup,
} from "@/api/lib/groups";
import { zodIdParam } from "@/api/lib/params";
import { readConversation } from "@/api/lib/serialize";
import { requireViewer } from "@/api/lib/viewer";
import { zodConversation } from "@/contract/conversations";

export const updateGroupRoute = buildRoute({
  route: {
    method: "patch",
    path: "/{id}",
    description:
      "Change a group's name, description or, as its owner, whether new members see earlier messages",
    request: {
      params: zodIdParam,
      body: {
        required: true,
        content: {
          "application/json": {
            schema: z.object({
              description: zodGroupDescription.nullish(),
              name: zodGroupName.optional(),
              shareHistory: z.boolean().optional(),
              /** The version the change was made on; another one is a `conflict`. */
              version: z.number().int(),
            }),
          },
        },
      },
    },
    responses: { ...REFUSALS, 200: json(zodConversation, "The group now") },
  },
  handler: async c => {
    const viewer = await requireViewer(c);
    const conversationId = c.req.valid("param").id;
    const input = c.req.valid("json");
    const [name, description] = await Promise.all([
      input.name === undefined
        ? undefined
        : cleanGroupText(c, viewer, input.name),
      input.description
        ? cleanGroupText(c, viewer, input.description)
        : input.description,
    ]);

    const row = await c.get("db").transaction(async tx => {
      await assertMayAct(tx, viewer);
      const access = await loadGroup(c, tx, {
        conversationId,
        lock: true,
        viewer,
      });
      assertGroupRole(access, ["owner", "admin"]);
      const { conversation } = access;
      if (conversation.version !== input.version) return refuse("conflict");

      const isRenamed = name !== undefined && name !== conversation.name;
      const nextDescription =
        description === undefined
          ? conversation.description
          : description === ""
            ? null
            : description;
      const shareHistory = input.shareHistory ?? conversation.shareHistory;
      const isShared = shareHistory !== conversation.shareHistory;
      if (isShared) assertGroupRole(access, ["owner"]);
      if (
        !isRenamed &&
        !isShared &&
        nextDescription === conversation.description
      ) {
        return null;
      }
      const event: SystemEvent = isRenamed
        ? {
            actorId: viewer.id,
            targetId: null,
            type: "group_renamed",
            value: name,
          }
        : {
            actorId: viewer.id,
            targetId: null,
            type: "group_updated",
            value: null,
          };

      return await touchGroup(
        tx,
        conversationId,
        {
          description: nextDescription,
          shareHistory,
          ...(isRenamed && { name }),
        },
        event,
      );
    });
    if (row) await announceGroup(c, { conversationId, row });

    return c.json(
      await readConversation(c, viewer, conversationId),
      200,
      PRIVATE,
    );
  },
});
