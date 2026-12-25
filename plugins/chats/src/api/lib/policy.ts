import type { WriteBlock } from "@/contract/conversations";
import type { ConversationKind, ConversationStatus } from "@/contract/values";

/**
 * The rules, as pure functions of facts read live from the database. Every way
 * into chats - routes, the socket, scheduled sends, previews, search, files and
 * AI - decides through these, so no path is more generous than another.
 */

/** What stands between two members, whoever acts. */
export interface PairFacts {
  /** A block in either direction. */
  isBlocked: boolean;
  /**
   * The other account exists and its roles open chats. A suspended member can
   * still be written to: a refusal would tell others about the suspension.
   */
  isPeerReachable: boolean;
  peerAllowsDirect: boolean;
  viewerAllowsDirect: boolean;
}

/**
 * Whether the pair may exchange anything directly. The viewer's own switch is
 * named, since they can change it; everything about the other member is one
 * neutral `unavailable`.
 */
export const directBlock = (
  facts: PairFacts,
): "direct_off" | "unavailable" | null => {
  if (!facts.viewerAllowsDirect) return "direct_off";
  if (facts.isBlocked || !facts.isPeerReachable || !facts.peerAllowsDirect) {
    return "unavailable";
  }

  return null;
};

export type StartDecision = "direct" | "direct_off" | "request" | "unavailable";

/** How a first message to someone goes out: straight away, as a request, or not at all. */
export const startDecision = (
  facts: PairFacts & {
    audience: "following" | "members" | "mutual" | "nobody" | "roles";
    isInAudience: boolean;
    peerAllowsRequests: boolean;
  },
): StartDecision => {
  const block = directBlock(facts);
  if (block) return block;
  if (facts.isInAudience) return "direct";

  return facts.audience !== "nobody" && facts.peerAllowsRequests
    ? "request"
    : "unavailable";
};

/**
 * The state of a conversation as one side is told it. Whoever sent a request
 * never learns that it was declined: it stays pending until it would have
 * expired anyway. An unanswered request that ran out, or that its sender took
 * back (`closedById`), reads as closed.
 */
export const statusFor = (
  conversation: {
    closedById: null | number;
    initiatorId: null | number;
    requestExpiresAt: Date | null;
    status: ConversationStatus;
  },
  viewerId: number,
  now: Date = new Date(),
): ConversationStatus => {
  const { requestExpiresAt, status } = conversation;
  const isOver =
    conversation.closedById !== null ||
    (requestExpiresAt !== null && requestExpiresAt <= now);
  if (status === "request") return isOver ? "closed" : "request";
  if (status === "declined" && conversation.initiatorId === viewerId) {
    return isOver ? "closed" : "request";
  }

  return status;
};

/** Everything that decides whether the viewer can write in one conversation now. */
export interface WriteFacts {
  /** Their role lets them use chats, and post here when it is the global chat. */
  hasGrant: boolean;
  /** A posting restriction, suspension, hold or pending deletion on the account. */
  isRestricted: boolean;
  kind: ConversationKind;
  /** Only for the global chat: the site made it read-only. */
  isReadOnly: boolean;
  /** Only for the global chat. */
  isSilenced: boolean;
  /** Only for direct conversations. */
  pair: null | PairFacts;
  status: ConversationStatus;
  /** Who started the direct conversation. */
  viewerStarted: boolean;
}

/**
 * Why the viewer cannot write, or `null` when they can. The order matters:
 * their account first, then the pair, then the conversation's own state.
 */
export const writeBlock = (facts: WriteFacts): null | WriteBlock => {
  if (facts.isRestricted) return "restricted";
  if (!facts.hasGrant) return "not_allowed";
  if (facts.kind === "global") {
    if (facts.isSilenced) return "silenced";

    return facts.isReadOnly ? "read_only" : null;
  }
  if (facts.pair) {
    const block = directBlock(facts.pair);
    // A request that waits anyway keeps saying so: a change would date a block.
    if (
      block === "unavailable" &&
      facts.status === "request" &&
      facts.viewerStarted
    ) {
      return "request_pending";
    }
    if (block) return block;
  }
  if (facts.status === "request") {
    return facts.viewerStarted ? "request_pending" : "request_received";
  }
  if (facts.status === "declined") return "declined";

  return facts.status === "closed" ? "closed" : null;
};

/** Whether receipts flow between two members: both share them and neither blocks or ignores the other. */
export const sharesReceipts = (facts: {
  isGlobal: boolean;
  isHidden: boolean;
  peerShares: boolean;
  viewerShares: boolean;
}): boolean =>
  !facts.isGlobal && !facts.isHidden && facts.peerShares && facts.viewerShares;

/** `now` inside a daily window in minutes of the day; `from > to` runs over midnight. */
export const isInQuietHours = (
  minute: number,
  hours: { from: number; to: number } | null,
): boolean => {
  if (!hours || hours.from === hours.to) return false;

  return hours.from < hours.to
    ? minute >= hours.from && minute < hours.to
    : minute >= hours.from || minute < hours.to;
};
