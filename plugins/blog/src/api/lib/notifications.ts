import { buildContentNotifications } from "@vitnode/api/content/server";

import { blogCommentContentType } from "@/content/comment";
import { blogPostContentType } from "@/content/post";

/**
 * Tells a comment's author when someone replies to it. Server-only: registered
 * in `config.api.ts`, never imported by a page.
 *
 * Replies, plus members who follow the article: its `authorId` lists several
 * people, and the `threadReply` preset notifies one author per record, so a
 * new top-level comment notifies only the article's followers. The texts leave out `{title}`: the article's title
 * is localized, so the preset has no single title to pass. The link is the
 * comment's `/blog/comments/:slug` permalink, which redirects to its anchor
 * under the article in the reader's language.
 */
export const commentNotifications = buildContentNotifications({
  content: blogCommentContentType,
  root: blogPostContentType,
  rules: {
    replies: {
      id: "blog.comment_reply",
      preset: "threadReply",
      recipients: { authorField: "author", rootFollowers: true },
      messages: {
        label: "@vitnode/blog.notifications.comment_reply.label",
        description: "@vitnode/blog.notifications.comment_reply.description",
        comment: "@vitnode/blog.notifications.comment_reply.comment",
        reply: "@vitnode/blog.notifications.comment_reply.reply",
        followed: "@vitnode/blog.notifications.comment_reply.followed",
      },
      target: ({ content }) =>
        `/blog/comments/${encodeURIComponent(content.slug)}`,
      defaults: { inApp: true, email: "none" },
      email: true,
    },
  },
});

/**
 * Tells members who follow one of an article's authors that it was
 * published. The text leaves out `{title}` (it is localized), and the link is
 * `/blog/articles/:id`, which redirects to the article's friendly URL in the
 * reader's language. Server-only.
 */
export const postNotifications = buildContentNotifications({
  content: blogPostContentType,
  rules: {
    memberArticles: {
      id: "blog.member_article",
      preset: "authorPublication",
      recipients: { authorField: "authorId" },
      messages: {
        label: "@vitnode/blog.notifications.member_article.label",
        description: "@vitnode/blog.notifications.member_article.description",
        published: "@vitnode/blog.notifications.member_article.published",
      },
      target: ({ content }) => `/blog/articles/${content.id}`,
      email: true,
    },
  },
});
