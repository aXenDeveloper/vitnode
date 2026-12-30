import type { Context } from "hono";

import type { InviteOutcome } from "./group-invites";

import { chatsInvitationNotification } from "./notification-types";
import { publishAccount } from "./publish";

/** After the commit: the invited members' badges, and one notification each. */
export const announceInvites = async (
  c: Context,
  inviterId: number,
  { inviteIds }: Pick<InviteOutcome, "inviteIds">,
): Promise<void> => {
  if (inviteIds.length === 0) return;
  publishAccount(
    c,
    inviteIds.map(row => row.inviteeId),
  );
  for (const { inviteeId, inviteId } of inviteIds) {
    await c.get("notifications").publish({
      actorId: inviterId,
      data: { inviteId },
      idempotencyKey: `chats:invite:${inviteId}`,
      recipients: [inviteeId],
      subject: { id: inviteId, type: "chats.invite" },
      type: chatsInvitationNotification,
    });
  }
};

/** Takes back the notification of an invitation that was answered or withdrawn. */
export const clearInviteNotification = async (
  c: Context,
  inviteId: number,
): Promise<void> => {
  await c
    .get("notifications")
    .remove({ subject: { id: inviteId, type: "chats.invite" } });
};
