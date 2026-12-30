import type { ContentPublicPerson } from "@vitnode/api/content/public-person";
import type { Context } from "hono";

import { core_user_follows } from "@vitnode/api/database/user-follows";
import { core_users } from "@vitnode/api/database/users";
import { loadPublicPeople } from "@vitnode/api/lib/public-people";
import {
  and,
  asc,
  eq,
  exists,
  isNull,
  ne,
  notExists,
  or,
  sql,
} from "drizzle-orm";

import type { ContactState } from "@/contract/conversations";

import {
  chats_conversations,
  chats_invites,
  chats_members,
} from "@/database/conversations";
import { roleSettings } from "@/role-settings";

import type { Actor, Db } from "./viewer";

import { loadAccess, loadPairFacts, loadStandings } from "./access";
import { loadContactDecisions } from "./contact";
import { refuse } from "./errors";
import { likeOf } from "./inbox-query";
import { directBlock } from "./policy";
import { loadRelations, notBlockedPair } from "./relations";
import { loadRoleValues } from "./role-values";
import {
  loadChatsSettings,
  loadPreferences,
  loadPreferencesOf,
} from "./settings";

const MAX_RESULTS = 20;
/** Matches checked for each result shown, since some may not be contacted. */
const MAX_CANDIDATES = 80;

/** Members by name; without a search, those the viewer follows or already writes with. */
const findCandidates = async (
  db: Db,
  viewer: Actor,
  search: string,
  groupId: null | number,
): Promise<number[]> => {
  const pattern = likeOf(search);
  const rows = await db
    .select({ id: core_users.id })
    .from(core_users)
    .where(
      and(
        ne(core_users.id, viewer.id),
        notBlockedPair(core_users.id, viewer.id),
        search === ""
          ? or(
              exists(
                db
                  .select({ id: core_user_follows.followingId })
                  .from(core_user_follows)
                  .where(
                    and(
                      eq(core_user_follows.followerId, viewer.id),
                      eq(core_user_follows.followingId, core_users.id),
                      isNull(core_user_follows.unfollowedAt),
                    ),
                  ),
              ),
              exists(
                db
                  .select({ id: chats_conversations.id })
                  .from(chats_conversations)
                  .where(
                    and(
                      eq(chats_conversations.kind, "direct"),
                      eq(chats_conversations.status, "open"),
                      sql`${chats_conversations.directLowId} = least(${core_users.id}, ${viewer.id}::int)`,
                      sql`${chats_conversations.directHighId} = greatest(${core_users.id}, ${viewer.id}::int)`,
                    ),
                  ),
              ),
            )
          : or(
              sql`${core_users.name} ilike ${pattern}`,
              sql`${core_users.nameCode} ilike ${pattern}`,
            ),
        groupId === null
          ? undefined
          : and(
              notExists(
                db
                  .select({ id: chats_members.id })
                  .from(chats_members)
                  .where(
                    and(
                      eq(chats_members.conversationId, groupId),
                      eq(chats_members.userId, core_users.id),
                      eq(chats_members.state, "active"),
                    ),
                  ),
              ),
              notExists(
                db
                  .select({ id: chats_invites.id })
                  .from(chats_invites)
                  .where(
                    and(
                      eq(chats_invites.conversationId, groupId),
                      eq(chats_invites.inviteeId, core_users.id),
                      eq(chats_invites.status, "pending"),
                      sql`${chats_invites.expiresAt} > ${new Date().toISOString()}`,
                    ),
                  ),
              ),
            ),
      ),
    )
    // Names that start with the search first.
    .orderBy(
      sql`(${core_users.name} ilike ${pattern.slice(1)}) desc`,
      asc(core_users.name),
      asc(core_users.id),
    )
    .limit(MAX_CANDIDATES);

  return rows.map(row => row.id);
};

/**
 * Members the viewer may write to, or invite to a group, by name. Someone they
 * may not reach is left out like someone who does not exist. The action checks
 * everything again.
 */
export const searchContacts = async (
  c: Context,
  viewer: Actor,
  {
    conversationId,
    purpose,
    search,
  }: {
    conversationId?: number;
    purpose: "direct" | "group";
    search: string;
  },
): Promise<ContentPublicPerson[]> => {
  const db = c.get("db");
  if (conversationId !== undefined) {
    const { conversation } = await loadAccess(c, db, {
      conversationId,
      viewer,
    });
    if (conversation.kind !== "group") refuse("not_found");
  }
  const ids = await findCandidates(db, viewer, search, conversationId ?? null);
  if (ids.length === 0) return [];
  const settings = await loadChatsSettings(db);

  let allowed: number[];
  if (purpose === "direct") {
    const relations = await loadRelations(db, viewer.id);
    const decisions = settings.directEnabled
      ? await loadContactDecisions(c, db, { relations, settings, viewer }, ids)
      : new Map<number, string>();
    allowed = ids.filter(id =>
      ["direct", "request"].includes(decisions.get(id) ?? ""),
    );
  } else {
    const [preferences, standings, canUse] = await Promise.all([
      loadPreferences(db, settings, ids),
      loadStandings(c, db, ids),
      loadRoleValues(c, db, roleSettings.access.use, ids),
    ]);
    allowed = ids.filter(
      id =>
        settings.groupsEnabled &&
        preferences.get(id)?.allowInvites === true &&
        standings.get(id) !== "gone" &&
        canUse.get(id) === true,
    );
  }
  const shown = allowed.slice(0, MAX_RESULTS);
  const people = await loadPublicPeople(c, shown);

  return shown.flatMap(id => people.get(id) ?? []);
};

/**
 * Whether the viewer can write to one member, and the conversation they already
 * have. Every "no" is the same `unavailable`, whether it is a block, a setting,
 * a restriction or an account that does not exist.
 */
export const loadContactState = async (
  c: Context,
  viewer: Actor,
  userId: number,
): Promise<ContactState> => {
  if (userId === viewer.id) {
    return { conversationId: null, state: "unavailable" };
  }
  const db = c.get("db");
  const [settings, relations, [existing]] = await Promise.all([
    loadChatsSettings(db),
    loadRelations(db, viewer.id),
    db
      .select({
        id: chats_conversations.id,
        status: chats_conversations.status,
      })
      .from(chats_conversations)
      .where(
        and(
          eq(chats_conversations.kind, "direct"),
          eq(chats_conversations.directLowId, Math.min(viewer.id, userId)),
          eq(chats_conversations.directHighId, Math.max(viewer.id, userId)),
        ),
      )
      .limit(1),
  ]);
  const decisions = await loadContactDecisions(
    c,
    db,
    { relations, settings, viewer },
    [userId],
  );
  const decision = settings.directEnabled ? decisions.get(userId) : null;
  // An open conversation goes on, whatever the other side's audience says now.
  const isOpen =
    existing?.status === "open" &&
    settings.directEnabled &&
    directBlock(
      await loadPairFacts(c, db, {
        peerId: userId,
        preferences: await loadPreferencesOf(db, settings, viewer.id),
        relations,
        settings,
      }),
    ) === null;

  return {
    conversationId: existing?.id ?? null,
    state:
      decision === "direct" || isOpen
        ? "direct"
        : decision === "request"
          ? "request"
          : "unavailable",
  };
};
