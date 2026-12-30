import type { WebSocketRegistry } from "@vitnode/api/ws/create-registry";
import type { Context } from "hono";
import type { WSContext } from "hono/ws";

import { SessionModel } from "@vitnode/api/models/session";
import { createMembershipSweeper } from "@vitnode/api/ws/membership-sweeper";
import { z } from "zod";

import type { ChatsClientMessage, ChatsServerMessage } from "@/contract/live";

import { chatsChannel, GLOBAL_ROOM } from "@/contract/live";
import { TYPING_EXPIRE_MS } from "@/contract/values";

import { newEventId, publishTo } from "../publish";
import { loadGlobalReaders } from "./readers";
import { loadTypingAudience } from "./typing";

const SWEEP_MS = 20_000;
const REAUTH_MS = 60_000;
/** A database that does not answer keeps a member this long, then they are out. */
const MAX_UNCHECKED_MS = 3 * REAUTH_MS;
const MAX_JOINS_PER_MINUTE = 60;
/** All of a browser's tabs share one connection. */
const MAX_FRAMES_PER_MINUTE = 240;
const MAX_TABS = 50;
/** Members shown typing in the global chat at once; one more says nothing new. */
const MAX_GLOBAL_TYPISTS = 10;
const SESSION_CHECKS_AT_ONCE = 10;

const zodTab = z.string().min(1).max(64);
const clientMessageSchema = z.discriminatedUnion("type", [
  z.strictObject({
    conversationId: z.number().int().positive().max(2_147_483_647),
    isTyping: z.boolean(),
    type: z.literal("typing"),
  }),
  z.strictObject({ tab: zodTab, type: z.literal("global.join") }),
  z.strictObject({ tab: zodTab, type: z.literal("global.leave") }),
]) satisfies z.ZodType<ChatsClientMessage>;

type TypingMessage = Extract<ChatsServerMessage, { type: "typing" }>;

/** A typing signal in the global chat, for the instances that hold its open panels. */
export interface GlobalTyping {
  excluded: number[];
  message: TypingMessage;
}

interface Membership {
  c: Context;
  checkedAt: number;
  /** The tabs with the panel open. */
  clientIds: Set<string>;
  sharesTyping: boolean;
  userId: number;
  ws: WSContext;
}

const logError = (message: string, error: unknown): void => {
  // oxlint-disable-next-line no-console
  console.error(message, error);
};

const sendTo = (ws: WSContext, data: ChatsServerMessage): void => {
  // The socket may close while a join or a check reads the database.
  if (ws.readyState >= 2) return;
  try {
    ws.send(JSON.stringify({ data, id: chatsChannel.id }));
  } catch {
    // It closed meanwhile; its close handling cleans up.
  }
};

/**
 * The server half of the chats channel on one socket host: who has the global
 * chat open here, and typing signals. A frame only names what the member wants;
 * who they are comes from the connection and what they may do from the database,
 * at every join, typing signal and once a minute for as long as they stay.
 */
export const createChatsLiveServer = ({
  bind = fn => fn,
  now = Date.now,
  publishGlobalTyping,
  registry,
}: {
  bind?: <A extends unknown[], R>(fn: (...args: A) => R) => (...args: A) => R;
  now?: () => number;
  /** Hands a typing signal to every other instance. */
  publishGlobalTyping: (typing: GlobalTyping) => void;
  registry: Pick<WebSocketRegistry, "join" | "leave">;
}) => {
  // The sweeper counts rooms by socket; chats have one room.
  const bySocket = new Map<WSContext, Map<string, Membership>>();
  const queues = new WeakMap<WSContext, Promise<void>>();
  const frames = new WeakMap<WSContext, { count: number; since: number }>();
  const typists = new Map<number, number>();

  const membershipOf = (ws: WSContext): Membership | undefined =>
    bySocket.get(ws)?.get(GLOBAL_ROOM);

  const closeTab = (membership: Membership, tab: string): void => {
    registry.leave(membership.ws, GLOBAL_ROOM, tab);
    membership.clientIds.delete(tab);
    if (membership.clientIds.size === 0) bySocket.delete(membership.ws);
  };

  const evict = (membership: Membership): void => {
    for (const tab of [...membership.clientIds]) closeTab(membership, tab);
    sendTo(membership.ws, { eventId: newEventId(), type: "global.refused" });
  };

  /** Checks members again, one query set for all of them, and lets go of who may not stay. */
  const recheck = async (memberships: Membership[]): Promise<void> => {
    if (memberships.length === 0) return;
    const isLive = new Map<Membership, boolean>();
    try {
      const readers = await loadGlobalReaders(memberships[0].c, [
        ...new Set(memberships.map(item => item.userId)),
      ]);
      const allowed = memberships.filter(item => readers.has(item.userId));
      for (let at = 0; at < allowed.length; at += SESSION_CHECKS_AT_ONCE) {
        await Promise.all(
          allowed.slice(at, at + SESSION_CHECKS_AT_ONCE).map(async item => {
            isLive.set(
              item,
              await new SessionModel(item.c).isLiveFor(item.userId),
            );
          }),
        );
      }
      for (const item of memberships) {
        // It may have closed, or joined anew, while this read.
        if (membershipOf(item.ws) !== item) continue;
        const reader = readers.get(item.userId);
        if (!reader || !isLive.get(item)) {
          evict(item);
          continue;
        }
        item.checkedAt = now();
        item.sharesTyping = reader.sharesTyping;
      }
    } catch (error) {
      logError("Chats live authorization error:", error);
      for (const item of memberships) {
        if (
          membershipOf(item.ws) === item &&
          item.checkedAt + MAX_UNCHECKED_MS <= now()
        ) {
          evict(item);
        }
      }
    }
  };

  const { allowJoin, startSweeper, stop, sweep } = createMembershipSweeper({
    bind,
    bySocket,
    now,
    recheck,
    intervalMs: SWEEP_MS,
    joinsPerMinute: MAX_JOINS_PER_MINUTE,
    onError: error => logError("Chats live sweep error:", error),
    reauthMs: REAUTH_MS,
  });

  const allowFrame = (ws: WSContext): boolean => {
    const time = now();
    const window = frames.get(ws);
    if (!window || window.since + 60_000 <= time) {
      frames.set(ws, { count: 1, since: time });

      return true;
    }
    window.count += 1;

    return window.count <= MAX_FRAMES_PER_MINUTE;
  };

  const join = async (
    c: Context,
    ws: WSContext,
    userId: number,
    tab: string,
  ): Promise<void> => {
    if (!allowJoin(ws)) return;
    const reader = (await loadGlobalReaders(c, [userId])).get(userId);
    if (!reader || !(await new SessionModel(c).isLiveFor(userId))) {
      const current = membershipOf(ws);
      if (current) evict(current);
      else sendTo(ws, { eventId: newEventId(), type: "global.refused" });

      return;
    }
    if (ws.readyState >= 2) return;
    const membership = membershipOf(ws) ?? {
      c,
      checkedAt: 0,
      clientIds: new Set<string>(),
      sharesTyping: false,
      userId,
      ws,
    };
    membership.checkedAt = now();
    membership.sharesTyping = reader.sharesTyping;
    if (!membership.clientIds.has(tab)) {
      const [oldest] = membership.clientIds;
      membership.clientIds.add(tab);
      registry.join(ws, GLOBAL_ROOM, tab);
      if (membership.clientIds.size > MAX_TABS) closeTab(membership, oldest);
    }
    bySocket.set(ws, new Map([[GLOBAL_ROOM, membership]]));
    startSweeper();
    sendTo(ws, { eventId: newEventId(), type: "global.joined" });
  };

  /** To the open panels on this instance whose member shares typing too. */
  const deliverGlobalTyping = ({ excluded, message }: GlobalTyping): void => {
    const isExcluded = new Set([message.userId, ...excluded]);
    for (const { sharesTyping, userId, ws } of [...bySocket.values()].flatMap(
      rooms => [...rooms.values()],
    )) {
      if (sharesTyping && !isExcluded.has(userId)) sendTo(ws, message);
    }
  };

  /** Keeps a busy global chat from announcing everyone who types. */
  const allowTypist = (userId: number, isTyping: boolean): boolean => {
    const time = now();
    for (const [id, until] of typists) if (until <= time) typists.delete(id);
    if (!isTyping) return typists.delete(userId);
    if (!typists.has(userId) && typists.size >= MAX_GLOBAL_TYPISTS) {
      return false;
    }
    typists.set(userId, time + TYPING_EXPIRE_MS);

    return true;
  };

  const type = async (
    c: Context,
    userId: number,
    {
      conversationId,
      isTyping,
    }: Extract<ChatsClientMessage, { type: "typing" }>,
  ): Promise<void> => {
    const audience = await loadTypingAudience(c, userId, conversationId);
    if (!audience) return;
    const message: TypingMessage = {
      conversationId,
      eventId: newEventId(),
      expiresAt: new Date(now() + TYPING_EXPIRE_MS).toISOString(),
      isTyping,
      type: "typing",
      userId,
    };
    if (audience.kind !== "global") {
      publishTo(c, audience.userIds, message);

      return;
    }
    if (!allowTypist(userId, isTyping)) return;
    const typing = { excluded: audience.excluded, message };
    deliverGlobalTyping(typing);
    publishGlobalTyping(typing);
  };

  const handleMessage = async (
    c: Context,
    ws: WSContext,
    message: ChatsClientMessage,
  ): Promise<void> => {
    if (message.type === "global.leave") {
      const membership = membershipOf(ws);
      if (membership?.clientIds.has(message.tab)) {
        closeTab(membership, message.tab);
      }

      return;
    }
    const userId = c.get("user")?.id;
    if (message.type === "global.join") {
      if (userId) await join(c, ws, userId, message.tab);
      else sendTo(ws, { eventId: newEventId(), type: "global.refused" });

      return;
    }
    if (userId) await type(c, userId, message);
  };

  return {
    deliverGlobalTyping,
    handle: async ({
      c,
      data,
      ws,
    }: {
      c: Context;
      data: unknown;
      ws: WSContext;
    }): Promise<void> => {
      if (!allowFrame(ws)) return;
      const parsed = clientMessageSchema.safeParse(data);
      if (!parsed.success) return;
      // One at a time per connection, so a leave never overtakes its join.
      const settled = (queues.get(ws) ?? Promise.resolve())
        .then(async () => {
          await handleMessage(c, ws, parsed.data);
        })
        .catch((error: unknown) => {
          logError("Chats live message error:", error);
        });
      queues.set(ws, settled);
      await settled;
    },
    memberCount: (): number => bySocket.size,
    onConnectionClose: (ws: WSContext): void => {
      bySocket.delete(ws);
    },
    /** Checks one member's open global chats now, or everyone's with `null`. */
    recheckGlobal: async (userId: null | number): Promise<void> => {
      await recheck(
        [...bySocket.values()]
          .flatMap(rooms => [...rooms.values()])
          .filter(item => userId === null || item.userId === userId),
      );
    },
    stop,
    sweep,
  };
};

export type ChatsLiveServer = ReturnType<typeof createChatsLiveServer>;
