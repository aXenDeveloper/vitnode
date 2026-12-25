import { moderationSanctionAppliedEvent } from "@vitnode/api/events/moderation";
import { userBlockedEvent } from "@vitnode/api/events/user-blocks";
import { userHoldPlacedEvent } from "@vitnode/api/events/users";
import { buildEventListener } from "@vitnode/api/lib/events";

import { cancelInvitesBetween, cancelInvitesTo } from "@/api/lib/group-invites";
import {
  cancelScheduledDirect,
  cancelScheduledOf,
} from "@/api/lib/scheduled-dispatch";

/** What is still waiting when a relationship or account changes. For the top-level `chats` module's `events`. */
export const chatsPendingListeners = [
  buildEventListener({
    event: userBlockedEvent,
    name: "chats-cancel-between-blocked",
    description:
      "Cancels scheduled messages and invitations between members after a block",
    handler: async (c, { blockedUserId, level, userId }) => {
      if (level !== "block") return;
      await cancelScheduledDirect(c, userId, blockedUserId);
      await cancelInvitesBetween(c.get("db"), userId, blockedUserId);
    },
  }),
  buildEventListener({
    event: moderationSanctionAppliedEvent,
    name: "chats-cancel-of-restricted",
    description:
      "Cancels what a member scheduled once they are suspended or may not post",
    handler: async (c, { type, userId }) => {
      if (type === "content_approval") return;
      await cancelScheduledOf(c, userId);
    },
  }),
  buildEventListener({
    event: userHoldPlacedEvent,
    name: "chats-cancel-of-held",
    description:
      "Cancels what an account on hold scheduled, and its invitations",
    handler: async (c, { userId }) => {
      await cancelScheduledOf(c, userId);
      await cancelInvitesTo(c.get("db"), userId);
    },
  }),
];
