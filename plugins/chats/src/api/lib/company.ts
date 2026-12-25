import type { Context } from "hono";

import { and, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";

import { chats_conversations, chats_members } from "@/database/conversations";

import type { Db } from "./viewer";

import { publishConversation } from "./publish";

/** Conversations whose other members one change reaches at once; the rest see it on their next read. */
const MAX_REACHED = 200;

type PrivateKind = "direct" | "group";

/** The member's newest open direct conversations and groups, with everyone in them. */
const loadCompany = async (
  db: Db,
  userId: number,
  kinds: PrivateKind[],
): Promise<Map<number, number[]>> => {
  const mine = await db
    .select({ id: chats_conversations.id })
    .from(chats_conversations)
    .innerJoin(
      chats_members,
      and(
        eq(chats_members.conversationId, chats_conversations.id),
        eq(chats_members.userId, userId),
        eq(chats_members.state, "active"),
      ),
    )
    .where(
      and(
        inArray(chats_conversations.kind, kinds),
        isNull(chats_conversations.deletedAt),
        or(
          ne(chats_conversations.kind, "direct"),
          eq(chats_conversations.status, "open"),
        ),
      ),
    )
    .orderBy(desc(chats_conversations.lastMessageAt))
    .limit(MAX_REACHED);
  if (mine.length === 0) return new Map();
  const rows = await db
    .select({ id: chats_members.conversationId, userId: chats_members.userId })
    .from(chats_members)
    .where(
      and(
        inArray(
          chats_members.conversationId,
          mine.map(row => row.id),
        ),
        eq(chats_members.state, "active"),
      ),
    );

  return new Map(
    [...Map.groupBy(rows, row => row.id)].map(([id, members]) => [
      id,
      members.map(member => member.userId),
    ]),
  );
};

/** Tells everyone this member talks with to read the conversation again - not what changed, or about whom. */
export const refreshCompany = async (
  c: Context,
  userId: number,
  kinds: PrivateKind[],
): Promise<void> => {
  const company = await loadCompany(c.get("db"), userId, kinds);
  for (const [conversationId, userIds] of company) {
    publishConversation(c, userIds, conversationId);
  }
};
