import type { Context } from "hono";

import { desc, eq } from "drizzle-orm";

import type { Invite } from "@/contract/conversations";

import { chats_conversations, chats_invites } from "@/database/conversations";

import type { Db } from "./viewer";

import { openInvitesTo } from "./inbox-badge";
import { loadGroupSizeLimits } from "./limits";
import { groupAvatarUrl, loadMemberCounts } from "./serialize-conversations";

const MAX_INVITES = 50;

/** Group invitations waiting for the viewer, with only what they need to decide. */
export const loadInvites = async (
  c: Context,
  db: Db,
  viewerId: number,
): Promise<Invite[]> => {
  const rows = await db
    .select({ conversation: chats_conversations, invite: chats_invites })
    .from(chats_invites)
    .innerJoin(
      chats_conversations,
      eq(chats_conversations.id, chats_invites.conversationId),
    )
    .where(openInvitesTo(viewerId))
    .orderBy(desc(chats_invites.id))
    .limit(MAX_INVITES);
  if (rows.length === 0) return [];
  const [counts, sizes] = await Promise.all([
    loadMemberCounts(
      db,
      rows.map(row => row.conversation.id),
    ),
    loadGroupSizeLimits(
      c,
      db,
      rows.map(row => row.conversation.ownerId),
    ),
  ]);

  return rows.map(({ conversation, invite }) => ({
    conversationId: conversation.id,
    createdAt: invite.createdAt.toISOString(),
    expiresAt: invite.expiresAt.toISOString(),
    groupAvatarUrl: groupAvatarUrl(conversation),
    groupName: conversation.name ?? "",
    id: invite.id,
    inviterId: invite.inviterId,
    maxMembers: sizes.get(conversation.ownerId ?? 0) ?? 0,
    memberCount: counts.get(conversation.id) ?? 0,
  }));
};
