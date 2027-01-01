import { defineContentType, field } from "@vitnode/api/content";

import { forumContainers } from "@/content/forums";

import { topicRef } from "./refs";
import { TOPIC_TAGS_MAX } from "./tags";

export const topicContentType = defineContentType({
  id: topicRef.id,
  tableName: "forum_topics",

  fields: {
    /** A `forum_prefixes` id; see `guardTopicPrefix` for who may set which. */
    prefix: field.number({ integer: true, min: 1, nullable: true }),
    title: field.text({ required: true, minLength: 3, maxLength: 200 }),
    // `42-hello-world`: titles may repeat, and an edited title keeps old links.
    slug: field.slug({ source: "title", idPrefix: true }),
    // Archived discussions: a private file may be confirmed for one post, and a
    // post whose author has no account may say who wrote it.
    body: field.richText({ attachmentBindings: true, required: true }),
    topicAnswers: field.textarea({
      nullable: true,
      maxLength: 32000,
      answersFor: "topicFields",
    }),
    author: field.user({ historicalAttribution: true }),
    forum: field.container({ definition: forumContainers, required: true }),
  },

  publication: true,
  // Staff move topics between forums from the AdminCP, moderators from the
  // topic page with `can_move` in both forums.
  move: { field: "forum", with: ["prefix"] },
  visibility: true,
  // A title is often too short to detect its language: it borrows the body's.
  autoTranslate: { fields: ["title", "body"], languageFrom: { title: "body" } },
  reports: true,
  reactions: true,
  follow: true,
  // Closed topics take no new comments; see `can_close` and
  // `can_comment_closed`, and the "Allow closing own content" role setting.
  close: true,
  views: true,
  // Tags from the vocabulary staff curate in AdminCP -> Content ->
  // Tags; readers follow a tag chip to a filtered search. An app can set another
  // limit: `forumApiPlugin({ topicTagsMax })`.
  tags: { max: TOPIC_TAGS_MAX, allowCreate: false },
  editorial: { revisions: { retention: 20 } },

  indexes: [
    { on: ["forum", "publishedAt"] },
    // The prefix filter, and how many topics a prefix has.
    { on: ["prefix", "publishedAt"] },
  ],

  publicApi: {
    path: "topics",
    fields: [
      "id",
      "title",
      "prefix",
      "slug",
      "body",
      "topicAnswers",
      "forum",
      "publishedAt",
      "closedAt",
      "createdAt",
      "updatedAt",
    ],
    // A topic list never renders the body, and it is the heaviest column.
    listFields: [
      "id",
      "title",
      "prefix",
      "slug",
      "forum",
      "publishedAt",
      "closedAt",
      "createdAt",
      "updatedAt",
    ],
    filterableFields: ["forum"],
    orderableFields: ["publishedAt", "updatedAt"],
    people: ["author"],
  },

  publicWrite: {
    ownership: { field: "author" },
    create: {
      fields: ["title", "body", "forum", "prefix", "topicAnswers"],
      status: "published",
    },
    update: { fields: ["title", "body", "prefix", "topicAnswers"] },
  },

  delivery: {
    path: "/forum/topics/:slug",
    redirects: true,
    seo: {
      titleField: "title",
      descriptionField: "body",
      openGraph: {},
    },
    sitemap: { changeFrequency: "daily", priority: 0.6 },
  },

  search: {
    titleField: "title",
    contentFields: ["body"],
    authorField: "author",
    pathTemplate: "/forum/topics/{slug}",
    context: { field: "forum", pathTemplate: "/forum/{slug}" },
  },

  admin: { titleField: "title" },
});
