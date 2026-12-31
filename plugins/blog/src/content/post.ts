import { defineContentType, field } from "@vitnode/api/content";

import { blogCategoryContentType } from "./category";
import { BLOG_POST_DEFAULT_LOCALE, blogPostRef } from "./refs";

/**
 * The blog article (`blog.post`, table `blog_posts`) - the blog's reference
 * for a fully featured content type.
 *
 * - Localized title, slug, body and cover alt text, falling back to
 *   the `en` translation when a locale has none of its own. Categories,
 *   authors and the cover image are shared across languages.
 * - Draft/publish lifecycle with scheduling, revisions (20 kept per article),
 *   30-minute preview links and live editing in the AdminCP.
 * - Duplication, hiding (visibility) and user reports for moderation.
 * - View counts, guests included.
 * - A public API at `content/blog`, site search, and delivery with SEO
 *   metadata, sitemap and hreflang entries and redirects from retired slugs.
 * - At least one category; a category that still has articles cannot be
 *   deleted. Articles move between categories with the Move action.
 *
 * Browser-safe: the server model that binds it to Drizzle is `postContent` in
 * `@vitnode/blog/database/posts`.
 */
export const blogPostContentType = defineContentType({
  id: blogPostRef.id,
  tableName: "blog_posts",

  localization: {
    defaultLocale: BLOG_POST_DEFAULT_LOCALE,
    // A locale with no translation of its own is served the default language's.
    fallback: "default",
  },

  publication: true,
  autoTranslate: { fields: ["content"] },

  // An article is readable only when every one of its categories allows it.
  // Comments under it follow the article without an option of their own.
  access: { from: "categoryId" },

  duplication: true,
  // "Move" in the AdminCP files an article under another category; one in
  // several categories ends up in exactly the one it was moved to.
  move: { field: "categoryId" },

  visibility: true,

  reports: true,
  reactions: true,
  follow: true,
  // Counts readers, guests included; the article page reports the view.
  views: true,

  editorial: {
    revisions: { retention: 20 },
    preview: { expiresInMinutes: 30, pathTemplate: "/blog/preview/{token}" },
    automations: true,
    scheduling: true,
  },
  liveEditing: true,
  workflow: {
    assignments: true,
    initial: "writing",
    states: {
      writing: { label: "Writing", labels: { pl: "W przygotowaniu" } },
      review: { label: "In review", labels: { pl: "W recenzji" } },
      approved: { label: "Approved", labels: { pl: "Zatwierdzono" } },
    },
    transitions: {
      submit: {
        from: ["writing"],
        to: "review",
        label: "Request review",
        labels: { pl: "Poproś o recenzję" },
      },
      revise: {
        from: ["review", "approved"],
        to: "writing",
        label: "Request edits",
        labels: { pl: "Poproś o poprawki" },
      },
      approve: {
        from: ["review"],
        to: "approved",
        permission: "can_publish",
        label: "Approve article",
        labels: { pl: "Zatwierdź artykuł" },
      },
    },
  },

  fields: {
    categoryId: field.relation({
      min: 1,
      multiple: true,
      onDelete: "restrict",
      target: () => blogCategoryContentType,
    }),

    authorId: field.user({ min: 1, multiple: true, ordered: true }),

    title: field.text({
      localized: true,
      required: true,
      minLength: 3,
      maxLength: 255,
    }),
    // Derived from the localized title, per language. Kept unique per language,
    // and the addresses it has retired are remembered.
    friendlyUrl: field.slug({
      localized: true,
      maxLength: 255,
      source: "title",
    }),
    content: field.richText({ localized: true, required: true }),

    coverImage: field.file({
      maxBytes: 5 * 1024 * 1024,
      allowedExtensions: [".jpg", ".jpeg", ".png", ".webp", ".avif"],
      allowedMimeTypes: ["image/jpeg", "image/png", "image/webp", "image/avif"],
    }),

    coverImageAlt: field.text({
      localized: true,
      nullable: true,
      maxLength: 255,
    }),
  },

  publicApi: {
    path: "blog",
    fields: [
      // Delivery resolves localized alternates by identifier, so a localized
      // delivery content type that withheld `id` would carry an empty alternate
      // set.
      "id",
      "title",
      "friendlyUrl",
      "content",
      "categoryId",
      // A file crosses the public boundary as the normalised descriptor - `{ id,
      // name, url, mimeType, size, width, height }` - and never as the
      // `core_files.id` the column holds: a reader has no route to resolve an
      // identifier through, and the storage key, the uploader and the metadata
      // bag are not part of the shape.
      "coverImage",
      "coverImageAlt",
      "publishedAt",
      "updatedAt",
    ],
    // What a card on `/blog` needs. The rich-text body is left to the detail
    // route, so a page of 12 articles never selects 12 full documents.
    listFields: [
      "id",
      "title",
      "friendlyUrl",
      "categoryId",
      "coverImage",
      "coverImageAlt",
      "publishedAt",
    ],
    searchableFields: ["title", "content"],
    // Shared columns only: a list ordered by a localized title would reshuffle
    // itself per language, and a cursor would mean two positions at once.
    orderableFields: ["publishedAt"],
    filterableFields: ["categoryId", "friendlyUrl"],
    people: ["authorId"],
    defaultOrderBy: "publishedAt",
    defaultOrder: "desc",
  },

  search: {
    titleField: "title",
    contentFields: ["title", "content"],
    pathTemplate: "/blog/article/{slug}",
    authorField: "authorId",
    imageField: "coverImage",
  },

  delivery: {
    path: blogPostRef.delivery.path,
    redirects: true,
    seo: {
      titleField: "title",
      descriptionField: "content",
      openGraph: { generateImage: false, imageField: "coverImage" },
    },
    sitemap: { changeFrequency: "weekly", priority: 0.7 },
    hreflang: { xDefault: "defaultLocale" },
  },

  indexes: [{ on: ["status", "createdAt"] }],

  admin: {
    // "Article" in the AdminCP - the noun is `@vitnode/blog.content.post.label`,
    // an ICU plural resolved per language. `blog.post` in the database and the
    // API, which is what this module name would have been derived from.
    permissionModule: "posts",
    // The URL says what the screen says: `/admin/blog/articles`, plural,
    // because it is a list of them. The id it would otherwise be derived from
    // stays `blog.post`, which is the half nobody types.
    path: "blog/articles",
    // The localized title, resolved in the reader's own language - the same
    // display projection the category uses. It is not a base-table column and it
    // never becomes one: `orderableFields` is untouched, and a list sorted by a
    // per-language value would reshuffle itself per reader.
    titleField: "title",
    // Both actions, so a create hands straight over to the article's own edit
    // page.
    create: { mode: "page" },
    edit: { mode: "page" },
    list: {
      columns: ["title", "authorId", "status", "publishedAt", "updatedAt"],
      searchableFields: ["title"],
      thumbnailField: "coverImage",
    },
  },
});
