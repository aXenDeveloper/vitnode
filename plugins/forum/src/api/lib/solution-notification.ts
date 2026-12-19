import { contentNotificationAccess } from "@vitnode/api/content/server";
import { buildNotificationType } from "@vitnode/api/lib/notifications/registry";
import { z } from "zod";

import { loadEffectiveSolutions } from "@/api/modules/forum/lib/solution-eligibility";
import { commentContentType } from "@/content/comment";
import { commentPermalink } from "@/pages/forum-links";

const zodSolutionNotification = z.object({
  /** The answer, as the content notification access check reads it. */
  contentId: z.string(),
  contentTypeId: z.string(),
  /** The topic. */
  rootId: z.string(),
  commentSlug: z.string(),
  topicTitle: z.string(),
});

/**
 * Tells a member their reply was marked as a topic's solution. Delivered and
 * listed only while that reply is still the topic's effective solution and
 * the member can still read it; members who block or ignore whoever chose it
 * get nothing, and one reply is announced once per topic however often it is
 * chosen again. Server-only.
 */
export const forumSolutionNotification = buildNotificationType({
  id: "forum.comment_solution",
  icon: "check-circle",
  version: 1,
  schema: zodSolutionNotification,
  category: "content",
  label: "@vitnode/forum.notifications.comment_solution.label",
  description: "@vitnode/forum.notifications.comment_solution.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  subjectType: "forum.comment",
  access: contentNotificationAccess({
    content: commentContentType,
    policy: "content",
    filter: async ({ c, contentId, rootId, userIds }) => {
      const topicId = Number(rootId);
      if (!Number.isSafeInteger(topicId)) return [];
      const effective = await loadEffectiveSolutions(c, [topicId]);

      return effective.get(topicId) === Number(contentId) ? userIds : [];
    },
  }),
  present: ({ actors, data, t }) => ({
    target: commentPermalink(data.commentSlug),
    title: t("@vitnode/forum.notifications.comment_solution.selected", {
      actor: actors[0]?.name ?? t("@vitnode/forum.notifications.someone"),
      title: data.topicTitle,
    }),
  }),
});
