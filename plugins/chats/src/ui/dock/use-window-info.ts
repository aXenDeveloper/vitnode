import type { UserPresence } from "@vitnode/api/lib/user-presence";

import { useQuery } from "@tanstack/react-query";
import { userPresenceQueryOptions } from "@vitnode/core/views/presence/presence-query";
import { useTranslations } from "use-intl";

import type { DockWindow } from "@/client/dock-store";
import type {
  Conversation,
  ConversationSummary,
} from "@/contract/conversations";
import type { ChatPeople } from "@/contract/messages";

import { isGone } from "@/client/api";
import { useIsRevoked } from "@/client/live-store";
import { conversationQueryOptions } from "@/client/queries";

import {
  displayName,
  useConversationLabels,
} from "../inbox/conversation-label";

/** What the dock shows of a conversation around its thread. */
export interface WindowInfo {
  avatar: Pick<ConversationSummary, "avatarUrl" | "kind" | "peerId">;
  /** `undefined` while it loads, and for a member without one yet. */
  conversation: Conversation | undefined;
  /** The viewer has no access to it any more. */
  isGone: boolean;
  /** Unread messages here stay out of the header badge, so theirs is quiet too. */
  isMuted: boolean;
  isPending: boolean;
  name: string;
  people: ChatPeople;
  presence: undefined | UserPresence;
  unread: number;
}

export const useWindowInfo = (
  { conversationId, person }: DockWindow,
  viewerId: number,
): WindowInfo => {
  const t = useTranslations("@vitnode/chats.dock");
  const { nameOf } = useConversationLabels();
  const isRevoked = useIsRevoked(conversationId ?? 0);
  const { data, error, isPending } = useQuery({
    ...conversationQueryOptions(viewerId, conversationId ?? 0),
    enabled: conversationId !== null && !isRevoked,
  });
  const conversation = conversationId === null || isRevoked ? undefined : data;
  const peerId = conversation ? conversation.peerId : (person?.id ?? null);
  const presence = useQuery({
    ...userPresenceQueryOptions({ userId: peerId ?? 0, viewerId }),
    enabled: peerId !== null,
  }).data;

  return {
    avatar: conversation ?? { avatarUrl: null, kind: "direct", peerId },
    conversation,
    isGone: conversationId !== null && (isRevoked || isGone(error)),
    isMuted: conversation?.viewer.notificationMode === "none",
    isPending: conversationId !== null && isPending && !isRevoked,
    name: conversation
      ? nameOf(conversation, conversation.people)
      : person
        ? displayName(person)
        : t("new_message"),
    people: conversation?.people ?? (person ? { [person.id]: person } : {}),
    presence,
    unread: conversation?.unreadCount ?? 0,
  };
};
