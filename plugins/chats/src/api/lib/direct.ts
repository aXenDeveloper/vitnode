import type { Context } from "hono";

import { lockContentAuthorStanding } from "@vitnode/api/lib/moderation/sanctions/load";
import { and, eq } from "drizzle-orm";

import type { SendMessageInput } from "@/contract/messages";
import type { ConversationStatus } from "@/contract/values";

import { REQUEST_TTL_DAYS } from "@/contract/values";
import { chats_conversations, chats_members } from "@/database/conversations";

import type { Access, ConversationRow } from "./access";
import type { MessageRow } from "./message-row";
import type { Actor, Db } from "./viewer";

import {
  assertCanWrite,
  directPeerId,
  loadAccess,
  loadPairFacts,
  loadStandings,
} from "./access";
import { dropDerivedAi } from "./ai/invalidate";
import { loadContactDecisions } from "./contact";
import { refuse } from "./errors";
import { loadActor } from "./groups";
import {
  assertActiveCapacity,
  assertCanStart,
  hasActiveCapacity,
  holdQuota,
  recordStart,
} from "./limits";
import { directBlock, statusFor } from "./policy";
import { holdBlocksBetween, loadRelations } from "./relations";
import { contextOn } from "./request-context";
import { loadChatsSettings } from "./settings";
import {
  findReplay,
  holdSends,
  prepareDraft,
  writeMessage,
} from "./write-message";

const DAY_MS = 24 * 60 * 60 * 1000;

/** What a write to a direct conversation did, for whoever announces it. */
export interface DirectOutcome {
  conversationId: number;
  /** `opened`: a request was accepted or a closed conversation opened again. */
  change: "none" | "opened" | "requested" | "started";
  peerId: number;
  /** A request was waiting for the viewer's answer and got it. */
  wasAccepted: boolean;
}

const pairOf = (first: number, second: number) => ({
  directHighId: Math.max(first, second),
  directLowId: Math.min(first, second),
});

const findPair = async (
  tx: Db,
  first: number,
  second: number,
): Promise<ConversationRow | null> => {
  const pair = pairOf(first, second);
  const [row] = await tx
    .select()
    .from(chats_conversations)
    .where(
      and(
        eq(chats_conversations.kind, "direct"),
        eq(chats_conversations.directLowId, pair.directLowId),
        eq(chats_conversations.directHighId, pair.directHighId),
      ),
    )
    .for("update");

  return row ?? null;
};

const requestExpiry = (): Date =>
  new Date(Date.now() + REQUEST_TTL_DAYS * DAY_MS);

const setStatus = async (
  tx: Db,
  conversation: Pick<ConversationRow, "id" | "version">,
  change: {
    closedById?: null | number;
    initiatorId?: number;
    requestExpiresAt?: Date | null;
    status: ConversationStatus;
  },
): Promise<void> => {
  await tx
    .update(chats_conversations)
    .set({ ...change, version: conversation.version + 1 })
    .where(eq(chats_conversations.id, conversation.id));
  // Who takes part changed, so nothing AI made before counts any more.
  await dropDerivedAi(tx, { conversationId: conversation.id });
};

/**
 * Holds everything a direct conversation's state depends on, in the one lock
 * order chats use: the viewer's account and sends, both sides' capacity, the
 * blocks between them. The conversation's row comes after.
 */
const holdPair = async (
  tx: Db,
  viewerId: number,
  peerId: number,
): Promise<void> => {
  await lockContentAuthorStanding(tx, viewerId);
  await holdSends(tx, viewerId);
  await holdQuota(tx, viewerId, peerId);
  await holdBlocksBetween(tx, viewerId, peerId);
};

/** The viewer's own side: the site's switch and an account that may write. */
const assertMayContact = async (
  scoped: Context,
  tx: Db,
  viewer: Actor,
): Promise<void> => {
  const { directEnabled } = await loadChatsSettings(tx);
  if (!directEnabled) refuse("feature_off");
  const standing = (await loadStandings(scoped, tx, [viewer.id])).get(
    viewer.id,
  );
  if (standing !== "allowed" && standing !== "approval") refuse("restricted");
};

/** How the viewer may reach the other side now, or the refusal. */
const decide = async (
  scoped: Context,
  tx: Db,
  viewer: Actor,
  peerId: number,
): Promise<"direct" | "request"> => {
  const [settings, relations] = await Promise.all([
    loadChatsSettings(tx),
    loadRelations(tx, viewer.id),
  ]);
  const decision =
    (
      await loadContactDecisions(scoped, tx, { relations, settings, viewer }, [
        peerId,
      ])
    ).get(peerId) ?? "unavailable";

  return decision === "direct" || decision === "request"
    ? decision
    : refuse(decision);
};

/** Opens a request its recipient accepts, in the initiator's active capacity. */
const openAccepted = async (
  scoped: Context,
  tx: Db,
  access: Access,
): Promise<void> => {
  const { conversation, peerId } = access;
  const block = directBlock(await loadPairFacts(scoped, tx, access));
  if (block) refuse(block);
  const initiator = await loadActor(tx, peerId);
  // Their limit is their business: the recipient only learns that it cannot be.
  if (!initiator || !(await hasActiveCapacity(scoped, tx, initiator))) {
    refuse("unavailable");
  }
  await setStatus(tx, conversation, {
    closedById: null,
    requestExpiresAt: null,
    status: "open",
  });
};

/**
 * Opens a conversation that is closed for the viewer, who becomes the one whose
 * active capacity it uses. Never charges a start - unless it was a request that
 * nobody answered and the other side still only takes requests: then it is a
 * new request.
 */
const openAgain = async (
  scoped: Context,
  tx: Db,
  access: Access,
): Promise<"opened" | "requested"> => {
  const { conversation, peerId, viewer } = access;
  if (peerId === null) return refuse("unavailable");
  const decision = await decide(scoped, tx, viewer, peerId);
  const { closedById, initiatorId, requestExpiresAt } = conversation;
  const wasClosed = conversation.status === "closed";
  // They closed it themselves, or the other side is who asked to talk.
  const isWelcome =
    (wasClosed && closedById === viewer.id) ||
    ((!wasClosed || closedById === null) && initiatorId === peerId);
  if (decision === "request" && !isWelcome) {
    if (wasClosed && closedById !== null) refuse("unavailable");
    // One request at a time, also after taking it back: otherwise somebody
    // turned down could ask again and again. It answers the same either way.
    if (!wasClosed && requestExpiresAt && requestExpiresAt > new Date()) {
      refuse("request_withdrawn", { retryAt: requestExpiresAt });
    }
    await assertCanStart(scoped, tx, viewer, { isRequest: true });
    await recordStart(tx, viewer.id, conversation.id);
    await setStatus(tx, conversation, {
      closedById: null,
      initiatorId: viewer.id,
      requestExpiresAt: requestExpiry(),
      status: "request",
    });

    return "requested";
  }
  await assertActiveCapacity(scoped, tx, viewer);
  await setStatus(tx, conversation, {
    closedById: null,
    initiatorId: viewer.id,
    requestExpiresAt: null,
    status: "open",
  });

  return "opened";
};

const createPair = async (
  scoped: Context,
  tx: Db,
  viewer: Actor,
  peerId: number,
): Promise<{ change: "requested" | "started"; id: number } | null> => {
  const isRequest = (await decide(scoped, tx, viewer, peerId)) === "request";
  await assertCanStart(scoped, tx, viewer, { isRequest });
  const [created] = await tx
    .insert(chats_conversations)
    .values({
      ...pairOf(viewer.id, peerId),
      initiatorId: viewer.id,
      kind: "direct",
      requestExpiresAt: isRequest ? requestExpiry() : null,
      status: isRequest ? "request" : "open",
    })
    .onConflictDoNothing()
    .returning({ id: chats_conversations.id });
  if (!created) return null;
  await tx.insert(chats_members).values(
    [viewer.id, peerId].map(userId => ({
      conversationId: created.id,
      userId,
    })),
  );
  await recordStart(tx, viewer.id, created.id);

  return { change: isRequest ? "requested" : "started", id: created.id };
};

/**
 * Sends a message to a member, starting the one conversation the pair has when
 * there is none: conversation, both places in it, the start and the message
 * commit together. Two members writing to each other at the same moment end in
 * the same conversation. Writing back to a request accepts it; writing in a
 * closed one opens it again. Repeating a `clientId` returns the first message.
 */
export const sendDirect = async (
  c: Context,
  viewer: Actor,
  { message, userId }: { message: SendMessageInput; userId: number },
): Promise<{ isNew: boolean; outcome: DirectOutcome; row: MessageRow }> => {
  if (userId === viewer.id) refuse("cannot_message_self");
  const draft = await prepareDraft(contextOn(c, c.get("db")), viewer, message);

  return await c.get("db").transaction(async tx => {
    const scoped = contextOn(c, tx);
    await holdPair(tx, viewer.id, userId);
    let change: DirectOutcome["change"] = "none";
    let wasAccepted = false;
    let conversation = await findPair(tx, viewer.id, userId);
    if (conversation) {
      const replay = await findReplay(tx, {
        clientId: message.clientId,
        conversationId: conversation.id,
        senderId: viewer.id,
      });
      if (replay) {
        return {
          isNew: false,
          outcome: {
            change,
            conversationId: conversation.id,
            peerId: userId,
            wasAccepted,
          },
          row: replay,
        };
      }
    }
    await assertMayContact(scoped, tx, viewer);
    if (!conversation) {
      const created = await createPair(scoped, tx, viewer, userId);
      // Both quota locks are held, so only a writer outside chats could win this.
      if (!created) return refuse("conflict");
      change = created.change;
      conversation = await findPair(tx, viewer.id, userId);
      if (!conversation) return refuse("conflict");
    }
    const load = async (conversationId: number) =>
      await loadAccess(scoped, tx, { conversationId, lock: true, viewer });
    let access = await load(conversation.id);
    if (change === "none") {
      const status = statusFor(conversation, viewer.id);
      if (status === "request") {
        if (conversation.initiatorId === viewer.id) refuse("request_pending");
        await openAccepted(scoped, tx, access);
        change = "opened";
        wasAccepted = true;
      } else if (status !== "open") {
        change = await openAgain(scoped, tx, access);
      }
      if (change !== "none") access = await load(conversation.id);
    }
    if (change !== "requested") await assertCanWrite(scoped, tx, access);
    const row = await writeMessage(scoped, tx, access, draft);

    return {
      isNew: true,
      outcome: {
        change,
        conversationId: conversation.id,
        peerId: userId,
        wasAccepted,
      },
      row,
    };
  });
};

/** Runs `change` with everything held for a direct conversation the viewer is in. */
const changeDirect = async (
  c: Context,
  viewer: Actor,
  conversationId: number,
  change: (
    scoped: Context,
    tx: Db,
    access: Access,
  ) => Promise<Pick<DirectOutcome, "change"> & { wasAccepted?: boolean }>,
): Promise<DirectOutcome> =>
  await c.get("db").transaction(async tx => {
    const scoped = contextOn(c, tx);
    const [pair] = await tx
      .select({
        directHighId: chats_conversations.directHighId,
        directLowId: chats_conversations.directLowId,
        kind: chats_conversations.kind,
      })
      .from(chats_conversations)
      .where(eq(chats_conversations.id, conversationId))
      .limit(1);
    const peerId = pair && directPeerId(pair, viewer.id);
    if (pair?.kind !== "direct") return refuse("not_found");
    await holdPair(tx, viewer.id, peerId ?? viewer.id);
    const access = await loadAccess(scoped, tx, {
      conversationId,
      lock: true,
      viewer,
    });
    const outcome = await change(scoped, tx, access);

    return {
      change: outcome.change,
      conversationId,
      peerId: access.peerId ?? viewer.id,
      wasAccepted: outcome.wasAccepted ?? false,
    };
  });

/** Accepts a request; accepting twice answers the same. */
export const acceptRequest = async (
  c: Context,
  viewer: Actor,
  conversationId: number,
): Promise<DirectOutcome> =>
  await changeDirect(c, viewer, conversationId, async (scoped, tx, access) => {
    const { conversation } = access;
    if (conversation.status === "open") return { change: "none" };
    if (conversation.initiatorId === viewer.id) refuse("not_allowed");
    if (conversation.status !== "request") refuse("conflict");
    if (statusFor(conversation, viewer.id) !== "request") {
      refuse("request_expired");
    }
    await assertMayContact(scoped, tx, viewer);
    await openAccepted(scoped, tx, access);

    return { change: "opened", wasAccepted: true };
  });

/**
 * Turns a request down. Its sender is never told: for them it stays pending
 * until it would have expired.
 */
export const declineRequest = async (
  c: Context,
  viewer: Actor,
  conversationId: number,
): Promise<DirectOutcome> =>
  await changeDirect(c, viewer, conversationId, async (_scoped, tx, access) => {
    const { conversation } = access;
    if (conversation.initiatorId === viewer.id) refuse("not_allowed");
    if (conversation.status === "declined") return { change: "none" };
    if (conversation.status !== "request") refuse("conflict");
    // Not `setStatus`: a new version would tell the sender that something happened.
    await tx
      .update(chats_conversations)
      .set({ status: "declined" })
      .where(eq(chats_conversations.id, conversationId));

    return { change: "none" };
  });

/** Closes an open conversation, which frees its active place, or takes back the viewer's own request. */
export const closeDirect = async (
  c: Context,
  viewer: Actor,
  conversationId: number,
): Promise<DirectOutcome> =>
  await changeDirect(c, viewer, conversationId, async (_scoped, tx, access) => {
    const { conversation } = access;
    if (statusFor(conversation, viewer.id) === "closed") {
      return { change: "none" };
    }
    if (conversation.status === "open") {
      await setStatus(tx, conversation, {
        closedById: viewer.id,
        status: "closed",
      });

      return { change: "none" };
    }
    if (conversation.initiatorId !== viewer.id) refuse("not_allowed");
    // Still a request, not a closed conversation: nobody ever accepted it. When
    // it would have expired stays, for whoever wants to send it again.
    await tx
      .update(chats_conversations)
      .set({ closedById: viewer.id })
      .where(eq(chats_conversations.id, conversationId));

    return { change: "none" };
  });

/** Opens a closed conversation, or one the viewer turned down, again. */
export const reopenDirect = async (
  c: Context,
  viewer: Actor,
  conversationId: number,
): Promise<DirectOutcome> =>
  await changeDirect(c, viewer, conversationId, async (scoped, tx, access) => {
    const status = statusFor(access.conversation, viewer.id);
    if (status === "open") return { change: "none" };
    if (status === "request") {
      return refuse(
        access.conversation.initiatorId === viewer.id
          ? "request_pending"
          : "conflict",
      );
    }
    await assertMayContact(scoped, tx, viewer);

    return { change: await openAgain(scoped, tx, access) };
  });
