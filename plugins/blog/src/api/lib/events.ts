import { contentEvent, requireContentId } from "@vitnode/api/content";
import { buildEventListener } from "@vitnode/api/lib/events";
import { asc, eq } from "drizzle-orm";

import {
  blogCategoryCreatedEvent,
  blogCategoryDeletedEvent,
  blogCategoryUpdatedEvent,
  blogPostCreatedEvent,
  blogPostDeletedEvent,
  blogPostUpdatedEvent,
} from "@/api/event-definitions";
import { blogCategoryContentType } from "@/content/category";
import { blogPostContentType } from "@/content/post";
import { blog_posts_category_id as links } from "@/database/posts";

const legacyPostChange = (action: "created" | "updated") =>
  buildEventListener({
    event: contentEvent(blogPostContentType, action),
    name: `legacy-blog-post-${action}`,
    description: `Re-emits the blog's own blog.post.${action} event`,
    handler: async (c, { contentId: postId }) => {
      // Legacy consumers receive only the first category in the stored order.
      const [first] = await c
        .get("db")
        .select({ categoryId: links.relatedItemId })
        .from(links)
        .where(eq(links.itemId, postId))
        .orderBy(asc(links.position))
        .limit(1);
      if (!first) return;
      const categoryId = requireContentId(
        blogCategoryContentType.idStrategy,
        first.categoryId,
        blogPostContentType.id,
      );
      const event =
        action === "created" ? blogPostCreatedEvent : blogPostUpdatedEvent;
      await c.get("events").emit(event, {
        categoryId: Number(categoryId),
        postId,
      });
    },
  });

export const legacyPostCreatedListener = legacyPostChange("created");
export const legacyPostUpdatedListener = legacyPostChange("updated");

export const legacyPostDeletedListener = buildEventListener({
  event: contentEvent(blogPostContentType, "deleted"),
  name: "legacy-blog-post-deleted",
  description: "Re-emits the blog's own blog.post.deleted event",
  handler: async (c, payload) => {
    await c.get("events").emit(blogPostDeletedEvent, {
      postId: payload.contentId,
    });
  },
});

const legacyCategoryChange = (action: "created" | "updated") =>
  buildEventListener({
    event: contentEvent(blogCategoryContentType, action),
    name: `legacy-blog-category-${action}`,
    description: `Re-emits the blog's own blog.category.${action} event`,
    handler: async (c, { contentId: categoryId }) => {
      await c
        .get("events")
        .emit(
          action === "created"
            ? blogCategoryCreatedEvent
            : blogCategoryUpdatedEvent,
          { categoryId },
        );
    },
  });

export const legacyCategoryCreatedListener = legacyCategoryChange("created");
export const legacyCategoryUpdatedListener = legacyCategoryChange("updated");

export const legacyCategoryDeletedListener = buildEventListener({
  event: contentEvent(blogCategoryContentType, "deleted"),
  name: "legacy-blog-category-deleted",
  description: "Re-emits the blog's own blog.category.deleted event",
  handler: async (c, payload) => {
    await c.get("events").emit(blogCategoryDeletedEvent, {
      categoryId: payload.contentId,
      // See the payload's own note: a category with articles cannot be deleted,
      // so a deletion that happened had nothing to cascade.
      postIds: [],
    });
  },
});

/**
 * Listeners that re-emit the Content Engine's `content.blog.*` created, updated
 * and deleted events under the blog's older `blog.*` names, so existing
 * consumers keep working. Each runs as an ordinary listener of the `content.*`
 * event, through the installation's events adapter. Prefer the `content.*`
 * events for new code: they also cover publication, visibility, translations
 * and the other lifecycle actions, which have no `blog.*` name.
 *
 * Registered on the blog's top-level `admin` module, because event listeners
 * are only collected from top-level modules.
 */
export const blogLegacyEventListeners = [
  legacyCategoryCreatedListener,
  legacyCategoryDeletedListener,
  legacyCategoryUpdatedListener,
  legacyPostCreatedListener,
  legacyPostDeletedListener,
  legacyPostUpdatedListener,
];
