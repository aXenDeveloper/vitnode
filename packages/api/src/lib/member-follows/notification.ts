import { and, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import { richTextMentionHref } from "@/content/rich-text/mentions";
import { core_user_follows } from "@/database/user-follows";
import { buildNotificationType } from "@/lib/notifications/registry";

/**
 * Sent to a member someone started following. Follows within a day group
 * into one inbox item ("Anna and 4 others followed you"). Anonymous follows
 * never notify, and an item leaves the inbox once the follow ends.
 */
export const newFollowerNotification = buildNotificationType({
  id: "core.new_follower",
  icon: "user-plus",
  version: 1,
  schema: z.object({
    followerId: z.number().int(),
    /** The follower's URL name when they followed, for the link. */
    followerNameCode: z.string().max(255),
  }),
  category: "follows",
  label: "core.notifications.types.new_follower.label",
  description: "core.notifications.types.new_follower.description",
  defaults: { email: "none", inApp: true },
  email: true,
  grouping: { key: () => "followers", windowMinutes: 60 * 24 },
  requiresActor: true,
  // The follow must still be active and public.
  access: async ({ c, data, userIds }) => {
    if (userIds.length === 0) return [];
    const rows = await c
      .get("db")
      .select({ userId: core_user_follows.followingId })
      .from(core_user_follows)
      .where(
        and(
          eq(core_user_follows.followerId, data.followerId),
          inArray(core_user_follows.followingId, userIds),
          isNull(core_user_follows.unfollowedAt),
          eq(core_user_follows.anonymous, false),
        ),
      );

    return rows.map(row => row.userId);
  },
  present: ({ actorCount, actors, data, t }) => ({
    target: richTextMentionHref(data.followerNameCode),
    title: t("core.notifications.types.new_follower.title", {
      count: Math.max(actorCount, 1),
      name: actors[0]?.name ?? t("core.notifications.someone"),
    }),
  }),
});
