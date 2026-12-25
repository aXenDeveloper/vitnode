import type { BuildEventListenerReturn } from "@vitnode/api/lib/events";
import type { Context } from "hono";

import {
  moderationSanctionAppliedEvent,
  moderationSanctionRevokedEvent,
} from "@vitnode/api/events/moderation";
import {
  roleDeletedEvent,
  roleGrantCreatedEvent,
  roleGrantEndedEvent,
  rolePromotionAppliedEvent,
  roleSanctionAppliedEvent,
  roleSanctionRevokedEvent,
  roleUpdatedEvent,
} from "@vitnode/api/events/roles";
import {
  userBlockedEvent,
  userUnblockedEvent,
} from "@vitnode/api/events/user-blocks";
import {
  userDeletedEvent,
  userHoldPlacedEvent,
  userHoldReleasedEvent,
  userSessionsRevokedEvent,
  userUpdatedEvent,
} from "@vitnode/api/events/users";
import { buildEventListener } from "@vitnode/api/lib/events";

import { endPendingRequest, refreshShared } from "../block-changes";
import { refreshCompany } from "../company";
import { publishAccount } from "../publish";
import { recheckGlobalRoom } from "./recheck";

/** What one member may do changed: out of the global chat if need be, and their own tabs read it again. */
const refreshMember = async (c: Context, userId: number): Promise<void> => {
  await recheckGlobalRoom(userId);
  publishAccount(c, [userId]);
};

/** Role changes reach their members one by one on their next request; the open global chat is checked now. */
const recheckEveryone = async (): Promise<void> => {
  await recheckGlobalRoom(null);
};

const onMember = async (
  c: Context,
  { userId }: { userId: number },
): Promise<void> => {
  await refreshMember(c, userId);
};

const onHold = async (
  c: Context,
  { userId }: { userId: number },
): Promise<void> => {
  await refreshMember(c, userId);
  await refreshCompany(c, userId, ["direct"]);
};

/**
 * Keeps open windows in step with accounts, roles and relationships. Every
 * request checks these itself; this only makes a page that is already open read
 * them again. For the top-level `chats` module's `events`.
 */
export const chatsLiveListeners: BuildEventListenerReturn[] = [
  buildEventListener({
    event: userBlockedEvent,
    name: "chats-live-blocked",
    description:
      "Closes a waiting request between members and refreshes what they share after a block or ignore",
    handler: async (c, { blockedUserId, level, userId }) => {
      const pair = [userId, blockedUserId] as const;
      if (level === "block") {
        await endPendingRequest(c, ...pair);
        await refreshShared(c, pair, pair);

        return;
      }
      // Nobody hears that they are ignored, not even as a refresh.
      await refreshShared(c, pair, [userId]);
    },
  }),
  buildEventListener({
    event: userUnblockedEvent,
    name: "chats-live-unblocked",
    description:
      "Refreshes what two members share after a block or ignore ends",
    handler: async (c, { blockedUserId, level, userId }) => {
      const pair = [userId, blockedUserId] as const;
      await refreshShared(c, pair, level === "block" ? pair : [userId]);
    },
  }),
  buildEventListener({
    event: moderationSanctionAppliedEvent,
    name: "chats-live-sanctioned",
    handler: onMember,
  }),
  buildEventListener({
    event: moderationSanctionRevokedEvent,
    name: "chats-live-sanction-ended",
    handler: onMember,
  }),
  buildEventListener({
    event: userHoldPlacedEvent,
    name: "chats-live-held",
    handler: onHold,
  }),
  buildEventListener({
    event: userHoldReleasedEvent,
    name: "chats-live-hold-ended",
    handler: onHold,
  }),
  buildEventListener({
    event: userUpdatedEvent,
    name: "chats-live-user-updated",
    description: "The member's roles may have changed",
    handler: onMember,
  }),
  buildEventListener({
    event: userSessionsRevokedEvent,
    name: "chats-live-signed-out",
    handler: async (_c, { userId }) => await recheckGlobalRoom(userId),
  }),
  buildEventListener({
    event: userDeletedEvent,
    name: "chats-live-user-deleted",
    handler: async (_c, { userId }) => await recheckGlobalRoom(userId),
  }),
  buildEventListener({
    event: roleGrantCreatedEvent,
    name: "chats-live-role-granted",
    handler: onMember,
  }),
  buildEventListener({
    event: roleGrantEndedEvent,
    name: "chats-live-role-grant-ended",
    handler: onMember,
  }),
  buildEventListener({
    event: rolePromotionAppliedEvent,
    name: "chats-live-promoted",
    handler: onMember,
  }),
  buildEventListener({
    event: roleUpdatedEvent,
    name: "chats-live-role-updated",
    handler: recheckEveryone,
  }),
  buildEventListener({
    event: roleDeletedEvent,
    name: "chats-live-role-deleted",
    handler: recheckEveryone,
  }),
  buildEventListener({
    event: roleSanctionAppliedEvent,
    name: "chats-live-role-sanctioned",
    handler: recheckEveryone,
  }),
  buildEventListener({
    event: roleSanctionRevokedEvent,
    name: "chats-live-role-sanction-ended",
    handler: recheckEveryone,
  }),
];
