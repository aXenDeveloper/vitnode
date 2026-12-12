import { buildContentNotifications } from "@vitnode/api/content/server";

import { commentContentType } from "@/content/comment";
import { topicContentType } from "@/content/topic";
import {
  commentPermalink,
  FORUM_PENDING_HREF,
  topicHref,
} from "@/pages/forum-links";

/** Comments, replies, comments awaiting approval and decisions on them. Server-only. */
export const commentNotifications = buildContentNotifications({
  content: commentContentType,
  root: topicContentType,
  rules: {
    replies: {
      id: "forum.comment_reply",
      preset: "threadReply",
      recipients: {
        authorField: "author",
        rootAuthorField: "author",
        rootFollowers: true,
      },
      messages: {
        label: "@vitnode/forum.notifications.comment_reply.label",
        description: "@vitnode/forum.notifications.comment_reply.description",
        comment: "@vitnode/forum.notifications.comment_reply.comment",
        reply: "@vitnode/forum.notifications.comment_reply.reply",
        followed: "@vitnode/forum.notifications.comment_reply.followed",
      },
      target: ({ content }) => commentPermalink(content.slug),
      email: true,
    },
    decisions: {
      id: "forum.comment_decision",
      preset: "moderationDecision",
      messages: {
        label: "@vitnode/forum.notifications.comment_decision.label",
        description:
          "@vitnode/forum.notifications.comment_decision.description",
        approved: "@vitnode/forum.notifications.comment_decision.approved",
        rejected: "@vitnode/forum.notifications.comment_decision.rejected",
      },
      // A rejected comment is not on the topic page, but it is on the
      // author's own pending list.
      target: ({ content, decision }) =>
        decision.status === "approved"
          ? commentPermalink(content.slug)
          : FORUM_PENDING_HREF,
    },
    pending: {
      id: "forum.comment_pending",
      preset: "approvalPending",
      messages: {
        label: "@vitnode/forum.notifications.comment_pending.label",
        description: "@vitnode/forum.notifications.comment_pending.description",
        pending: "@vitnode/forum.notifications.comment_pending.pending",
      },
    },
  },
});

/**
 * New topics in a forum a member follows or by a member they follow, topics
 * awaiting approval and moderation decisions on topics. Server-only.
 */
export const topicNotifications = buildContentNotifications({
  content: topicContentType,
  rules: {
    newTopics: {
      id: "forum.forum_topic",
      preset: "containerPublication",
      recipients: { authorField: "author" },
      messages: {
        label: "@vitnode/forum.notifications.forum_topic.label",
        description: "@vitnode/forum.notifications.forum_topic.description",
        published: "@vitnode/forum.notifications.forum_topic.published",
      },
      target: ({ content }) => topicHref(content.slug),
      email: true,
    },
    memberTopics: {
      id: "forum.member_topic",
      preset: "authorPublication",
      recipients: { authorField: "author" },
      messages: {
        label: "@vitnode/forum.notifications.member_topic.label",
        description: "@vitnode/forum.notifications.member_topic.description",
        published: "@vitnode/forum.notifications.member_topic.published",
      },
      target: ({ content }) => topicHref(content.slug),
      email: true,
    },
    decisions: {
      id: "forum.topic_decision",
      preset: "moderationDecision",
      messages: {
        label: "@vitnode/forum.notifications.topic_decision.label",
        description: "@vitnode/forum.notifications.topic_decision.description",
        approved: "@vitnode/forum.notifications.topic_decision.approved",
        rejected: "@vitnode/forum.notifications.topic_decision.rejected",
      },
      target: ({ content, decision }) =>
        decision.status === "approved"
          ? topicHref(content.slug)
          : FORUM_PENDING_HREF,
    },
    pending: {
      id: "forum.topic_pending",
      preset: "approvalPending",
      messages: {
        label: "@vitnode/forum.notifications.topic_pending.label",
        description: "@vitnode/forum.notifications.topic_pending.description",
        pending: "@vitnode/forum.notifications.topic_pending.pending",
      },
    },
  },
});
