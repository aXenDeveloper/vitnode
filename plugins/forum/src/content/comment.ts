import { defineContentType, field } from "@vitnode/api/content";

import { topicContentType } from "@/content/topic";

import { commentRef, FORUM_COMMENT_MAX_DEPTH } from "./refs";

export { FORUM_COMMENT_MAX_DEPTH } from "./refs";

export const commentContentType = defineContentType({
  id: commentRef.id,
  tableName: "forum_comments",

  fields: {
    slug: field.slug({ generated: true }),
    // Archived discussions: a private file may be confirmed for one post, and a
    // post whose author has no account may say who wrote it.
    body: field.richText({ attachmentBindings: true, required: true }),
    author: field.user({ historicalAttribution: true }),
    topic: field.relation({
      target: () => topicContentType,
      required: true,
      container: true,
      onDelete: "cascade",
    }),
    parent: field.relation({
      self: true,
      nullable: true,
      onDelete: "set null",
    }),
  },

  publication: true,
  visibility: true,
  // "Delete" moves to the Recycle Bin; purged for good after 30 days.
  trash: { retentionDays: 30 },
  autoTranslate: { fields: ["body"] },
  // A comment has no title of its own, so moderators read its body.
  reports: { titleField: "body", snapshotFields: ["body"] },
  reactions: true,
  editorial: { revisions: { retention: 20 } },

  indexes: [
    { on: ["topic", "parent", "createdAt"] },
    // Feed cards scan both ends of a topic in publication order.
    { on: ["topic", "publishedAt", "id"] },
  ],

  publicApi: {
    path: "comments",
    fields: [
      "id",
      "slug",
      "body",
      "topic",
      "parent",
      "publishedAt",
      "createdAt",
      "updatedAt",
    ],
    filterableFields: ["topic"],
    people: ["author"],
  },

  publicWrite: {
    ownership: { field: "author" },
    create: { fields: ["body", "topic", "parent"], status: "published" },
    update: { fields: ["body"] },
  },

  search: {
    titleField: "topic",
    contentFields: ["body"],
    authorField: "author",
    pathTemplate: "/forum/comments/{slug}",
  },

  thread: {
    parent: "parent",
    root: "topic",
    maxDepth: FORUM_COMMENT_MAX_DEPTH,
  },

  admin: { titleField: "slug" },
});
