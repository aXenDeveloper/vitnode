import type {
  AnalyticsItemLabel,
  AnalyticsSection,
  AnalyticsViewer,
} from "@vitnode/api/analytics";
import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { defineAnalyticsSource } from "@vitnode/api/analytics";
import {
  contentDeliveryInternalPath,
  normalizeContentLocale,
  parseContentIdOf,
} from "@vitnode/api/content";
import {
  contentAccessAllowedScopes,
  contentAccessCondition,
  findContentAccessFamily,
  listContentLanguages,
  publicationColumns,
  publishedCondition,
} from "@vitnode/api/content/server";
import { and, eq, inArray, sql } from "drizzle-orm";

import {
  postTranslations,
  publicPostCondition,
  publicPostTranslation,
} from "@/api/lib/public-posts";
import { readCategorySummaries } from "@/api/modules/categories/routes/list.route";
import { categoryContent } from "@/database/categories";
import { blog_comments, commentContent } from "@/database/comments";
import {
  blog_posts,
  blog_posts_author_id,
  blog_posts_category_id,
  postContent,
} from "@/database/posts";

const requestLocale = (c: Context): string =>
  c.get("i18n").resolveLocale(c.req.query("locale"));

const publicComment = (): SQL | undefined =>
  publishedCondition(
    publicationColumns(commentContent.definition, commentContent.columns),
  );

/** Public articles whose every category `viewer` may read. */
const articleCondition = async (
  c: Context,
  viewer: AnalyticsViewer,
): Promise<SQL | undefined> => {
  const [published, access] = await Promise.all([
    publicPostCondition(c),
    viewer.all
      ? undefined
      : contentAccessCondition(c, postContent, "read", viewer.actor),
  ]);

  return and(published, access);
};

/** The categories `viewer` may read, by name like the blog's sidebar. */
const readCategories = async (
  c: Context,
  viewer: AnalyticsViewer,
): Promise<{ restricted: boolean; sections: AnalyticsSection[] }> => {
  const family = findContentAccessFamily(c, categoryContent.definition.id);
  if (!family) throw new Error("Blog categories are an access scope family.");
  const [categories, allowed] = await Promise.all([
    readCategorySummaries(c, requestLocale(c)),
    viewer.all
      ? null
      : contentAccessAllowedScopes(c, {
          action: "read",
          actor: viewer.actor,
          family,
        }),
  ]);
  const readable = allowed && new Set(allowed.ids);

  return {
    restricted: allowed ? !allowed.all : false,
    sections: categories
      .filter(({ id }) => !readable || readable.has(String(id)))
      .map(({ id, name, slug }) => ({
        href: `/blog/category/${encodeURIComponent(slug)}`,
        id: String(id),
        label: name,
      })),
  };
};

/** The categories of the enclosing query's article, in the article's order. */
const sectionIdsOf = (sections: readonly AnalyticsSection[]): SQL =>
  sql`array(select ${blog_posts_category_id.relatedItemId}::text from ${blog_posts_category_id} where ${and(
    eq(blog_posts_category_id.itemId, blog_posts.id),
    inArray(
      blog_posts_category_id.relatedItemId,
      sections.map(({ id }) => Number(id)),
    ),
  )} order by ${blog_posts_category_id.position})`;

interface PublicTranslation {
  languageId: number;
  slug: string;
  title: string;
}

/**
 * Picks the translation the article's page shows in the request's language.
 * An article that has no page there keeps a title, without a link.
 */
const articleLabeller = async (c: Context) => {
  const requested = normalizeContentLocale(requestLocale(c));
  const fallback = normalizeContentLocale(
    postContent.definition.localization.defaultLocale,
  );
  const locales = new Map(
    (await listContentLanguages(c))
      .filter(language => language.isEnabled)
      .map(({ id, locale }) => [id, normalizeContentLocale(locale)]),
  );

  return (
    translations: readonly PublicTranslation[],
  ): AnalyticsItemLabel | null => {
    const served = translations.filter(row => locales.has(row.languageId));
    const inLocale = (locale: string) =>
      served.find(row => locales.get(row.languageId) === locale);
    const shown = inLocale(requested) ?? inLocale(fallback);
    if (shown) {
      return {
        href: contentDeliveryInternalPath({
          definition: postContent.definition,
          slug: shown.slug,
        }),
        title: shown.title,
      };
    }
    const other = served.at(0);

    return other ? { href: null, title: other.title } : null;
  };
};

const translationSelection = {
  languageId: postTranslations.languageId,
  slug: postTranslations.friendlyUrl,
  title: postTranslations.title,
};

const articlesSource = defineAnalyticsSource({
  id: "articles",
  contentTypeId: postContent.definition.id,
  kind: "root",
  sectionsKey: "categories",

  read: async (c, viewer) => {
    const [where, categories] = await Promise.all([
      articleCondition(c, viewer),
      readCategories(c, viewer),
    ]);

    return {
      ...categories,
      items: sql`(select ${blog_posts.id} as "itemId", ${blog_posts.publishedAt} as "publishedAt", array(select ${blog_posts_author_id.relatedItemId} from ${blog_posts_author_id} where ${blog_posts_author_id.itemId} = ${blog_posts.id}) as "authorIds", ${sectionIdsOf(categories.sections)} as "sectionIds" from ${blog_posts} where ${where})`,
    };
  },

  describe: async (c, { ids, viewer }) => {
    const [labelOf, where] = await Promise.all([
      articleLabeller(c),
      articleCondition(c, viewer),
    ]);
    const rows = await c
      .get("db")
      .select({ id: blog_posts.id, ...translationSelection })
      .from(blog_posts)
      .innerJoin(
        postTranslations,
        and(
          eq(postTranslations.itemId, blog_posts.id),
          publicPostTranslation(),
        ),
      )
      .where(
        and(
          inArray(
            blog_posts.id,
            ids.flatMap(
              id => parseContentIdOf(postContent.definition, id) ?? [],
            ),
          ),
          where,
        ),
      )
      .orderBy(postTranslations.languageId);

    const labels = new Map<string, AnalyticsItemLabel>();
    for (const [id, translations] of Map.groupBy(rows, row => row.id)) {
      const label = labelOf(translations);
      if (label)
        labels.set(String(id), { href: label.href, title: label.title });
    }

    return labels;
  },
});

const commentsSource = defineAnalyticsSource({
  id: "comments",
  contentTypeId: commentContent.definition.id,
  kind: "reply",
  sectionsKey: "categories",

  read: async (c, viewer) => {
    const [where, categories] = await Promise.all([
      articleCondition(c, viewer),
      readCategories(c, viewer),
    ]);

    return {
      ...categories,
      items: sql`(select ${blog_comments.id} as "itemId", ${blog_comments.publishedAt} as "publishedAt", array_remove(array[${blog_comments.author}], null) as "authorIds", ${sectionIdsOf(categories.sections)} as "sectionIds" from ${blog_comments} inner join ${blog_posts} on ${blog_posts.id} = ${blog_comments.article} where ${and(publicComment(), where)})`,
    };
  },

  /** A comment has no title of its own: it goes by its article's. */
  describe: async (c, { ids, viewer }) => {
    const [labelOf, where] = await Promise.all([
      articleLabeller(c),
      articleCondition(c, viewer),
    ]);
    const rows = await c
      .get("db")
      .select({
        commentSlug: blog_comments.slug,
        id: blog_comments.id,
        ...translationSelection,
      })
      .from(blog_comments)
      .innerJoin(blog_posts, eq(blog_posts.id, blog_comments.article))
      .innerJoin(
        postTranslations,
        and(
          eq(postTranslations.itemId, blog_posts.id),
          publicPostTranslation(),
        ),
      )
      .where(
        and(
          inArray(
            blog_comments.id,
            ids.flatMap(
              id => parseContentIdOf(commentContent.definition, id) ?? [],
            ),
          ),
          publicComment(),
          where,
        ),
      )
      .orderBy(postTranslations.languageId);

    const labels = new Map<string, AnalyticsItemLabel>();
    for (const [id, translations] of Map.groupBy(rows, row => row.id)) {
      const label = labelOf(translations);
      if (!label) continue;
      labels.set(String(id), {
        // The permalink redirects to the article, so it needs its page.
        href: label.href
          ? `/blog/comments/${encodeURIComponent(translations[0].commentSlug)}`
          : null,
        title: label.title,
      });
    }

    return labels;
  },
});

/**
 * What Advanced Analytics counts in the blog, by the rules its public pages
 * follow. An article counts once, whatever its languages, on the day it was
 * first published: the Content Engine never rewrites `publishedAt`.
 */
export const blogAnalyticsSources = [articlesSource, commentsSource];
