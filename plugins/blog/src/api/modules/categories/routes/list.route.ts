import type { ContentPublicHiddenAccess } from "@vitnode/api/content/server";
import type { EnvVitNode } from "@vitnode/api/middlewares/global.middleware";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import {
  CONTENT_LOCALE_MAX_LENGTH,
  contentAccessTag,
  normalizeContentLocale,
  zodContentAccessFlags,
} from "@vitnode/api/content";
import {
  CONTENT_ACCESS_GUEST,
  contentListHiddenAccess,
  contentListPageCacheTags,
  contentLocaleHeaders,
  createContentAccess,
  findContentAccessFamily,
  flagsForAccessGroups,
  isContentAccessFamilyOpen,
  listContentLanguages,
  pinContentPublicGeneration,
  rememberContentPublicRead,
  resolveContentRequestLocale,
} from "@vitnode/api/content/server";
import { setPageCacheTags } from "@vitnode/api/lib/page-cache";
import { and, asc, count, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { publicPostConditionIn } from "@/api/lib/public-posts";
import { blog_categories, categoryContent } from "@/database/categories";
import {
  blog_posts,
  blog_posts_category_id,
  postContent,
} from "@/database/posts";
import { manifest } from "@/manifest.gen";

const { definition } = categoryContent;

/** One category as readers see it: never its translations, never its timestamps. */
export const zodBlogCategorySummary = z.object({
  /** What the viewer may do in the category, as its access rules decide. */
  access: zodContentAccessFlags,
  articleCount: z.number().int(),
  color: z.string().nullable(),
  /**
   * Whether a guest may read the category, whoever is asking. The category's
   * feed is offered only then, since feeds are always read as a guest.
   */
  guestCanRead: z.boolean(),
  id: z.number(),
  /** In the requested locale, or the default locale's when it has none. */
  name: z.string(),
  slug: z.string(),
  slugs: z.record(z.string(), z.string()),
});

type LocalizedBlogCategory = Omit<
  z.infer<typeof zodBlogCategorySummary>,
  "access" | "articleCount" | "guestCanRead"
>;

interface BlogArticleCounts {
  byCategory: Record<number, number>;
  total: number;
}

// Keep only the most recent locale so request input cannot grow a process-wide map.
let lastSort: undefined | { collator: Intl.Collator; locale: string };
const categorySort = (locale: string) => {
  if (lastSort?.locale !== locale)
    lastSort = { locale, collator: new Intl.Collator(locale) };
  return lastSort.collator;
};

const readCategorySummaries = async (
  c: Context<EnvVitNode>,
  locale: string | undefined,
): Promise<LocalizedBlogCategory[]> => {
  const rows = await c
    .get("db")
    .select({ color: blog_categories.color, id: blog_categories.id })
    .from(blog_categories)
    .orderBy(asc(blog_categories.id));

  if (!rows.length) return [];
  const [translations, languages] = await Promise.all([
    categoryContent
      .translationService?.(c)
      .findManyRowsForItems(rows.map(row => row.id)) ?? [],
    listContentLanguages(c),
  ]);
  const { defaultLocale, fallback } = definition.localization;
  const requested = locale ?? defaultLocale;
  const collator = categorySort(requested);
  const requestedKey = normalizeContentLocale(requested);
  const defaultKey = normalizeContentLocale(defaultLocale);
  const enabled = languages
    .filter(language => language.isEnabled)
    .map(({ locale }) => ({ locale, key: normalizeContentLocale(locale) }));
  const byCategory = Map.groupBy(translations, row => row.itemId);
  const summaries: LocalizedBlogCategory[] = [];
  for (const { id, color } of rows) {
    const localized = byCategory.get(id);
    if (!localized) continue;
    const byLocale = new Map<string, (typeof translations)[number]["values"]>();
    for (const row of localized) {
      const key = normalizeContentLocale(row.locale);
      if (!byLocale.has(key)) byLocale.set(key, row.values);
    }
    const defaults =
      fallback === "default" ? byLocale.get(defaultKey) : undefined;
    const values = byLocale.get(requestedKey) ?? defaults;
    if (!values?.name || !values.friendlyUrl) continue;
    const slugs: [string, string][] = [];
    for (const { locale, key } of enabled) {
      const slug = (byLocale.get(key) ?? defaults)?.friendlyUrl;
      if (slug) slugs.push([locale, slug]);
    }
    summaries.push({
      id,
      color,
      name: values.name,
      slug: values.friendlyUrl,
      slugs: Object.fromEntries(slugs),
    });
  }
  return summaries.sort((a, b) => collator.compare(a.name, b.name));
};

const readArticleCounts = async (
  c: Context<EnvVitNode>,
  locale: string | undefined,
  hidden?: ContentPublicHiddenAccess,
): Promise<BlogArticleCounts> => {
  const published = await publicPostConditionIn(c, locale, hidden);
  if (published === null) return { byCategory: {}, total: 0 };
  // Only articles this viewer may read are counted: a restricted category's
  // articles never show up in anybody else's totals.
  const condition = and(
    published,
    await createContentAccess(c).condition(postContent, "read"),
  );

  const db = c.get("db");
  const [rows, [totals]] = await Promise.all([
    db
      .select({
        categoryId: blog_posts_category_id.relatedItemId,
        value: count(),
      })
      .from(blog_posts_category_id)
      .innerJoin(blog_posts, eq(blog_posts_category_id.itemId, blog_posts.id))
      .where(condition)
      .groupBy(blog_posts_category_id.relatedItemId),
    db.select({ value: count() }).from(blog_posts).where(condition),
  ]);

  return {
    byCategory: Object.fromEntries(
      rows.map(row => [Number(row.categoryId), row.value]),
    ),
    total: totals.value,
  };
};

/**
 * Every blog category with its name in one language, its colour and how many
 * articles readers can open in it, plus the total for "All articles". Public:
 * categories have no draft state, and this is exactly the allowlist - no
 * translation metadata, no timestamps.
 *
 * Names are cached per locale until a category changes, counts until an
 * article changes: each half lives in its own content type's public-read
 * generation, and the response carries both list tags.
 */
export const publicCategoriesRoute = buildRoute({
  route: {
    method: "get",
    path: "/",
    description:
      "Every blog category with its name in the requested locale, its colour and its article count",
    request: {
      query: z.object({
        locale: z.string().min(1).max(CONTENT_LOCALE_MAX_LENGTH).optional(),
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              items: z.array(zodBlogCategorySummary),
              total: z.number().int(),
            }),
          },
        },
        description: "Every category, ordered by name",
      },
      404: { description: "The requested locale is not served" },
    },
  },
  handler: async c => {
    await Promise.all([
      pinContentPublicGeneration(c, definition.id),
      pinContentPublicGeneration(c, postContent.definition.id),
    ]);
    const resolved = await resolveContentRequestLocale(c, definition);
    if (!resolved) {
      throw new HTTPException(404, { message: "Locale not found." });
    }

    const key = {
      locale: resolved.locale ?? null,
      source: resolved.source,
    };
    const hidden = await contentListHiddenAccess(c, {
      model: postContent,
      pluginId: manifest.id,
    });
    const family = findContentAccessFamily(c, definition.id);
    if (!family) throw new Error("Blog categories are an access scope family.");
    const access = createContentAccess(c);
    // Shared only when no access rule of a category or an article can change
    // the answer; otherwise it is this viewer's own.
    const shareable =
      !hidden &&
      (await access.isOpen(postContent)) &&
      (await isContentAccessFamilyOpen(c, family));
    const [names, counts] = await Promise.all([
      rememberContentPublicRead(c, {
        contentTypeId: definition.id,
        key: { ...key, route: "@vitnode/blog:category-summaries" },
        load: async () => await readCategorySummaries(c, resolved.locale),
      }),
      !shareable
        ? readArticleCounts(c, resolved.locale, hidden)
        : rememberContentPublicRead(c, {
            contentTypeId: postContent.definition.id,
            key: { ...key, route: "@vitnode/blog:category-counts" },
            load: async () => await readArticleCounts(c, resolved.locale),
          }),
    ]);

    if (shareable) {
      setPageCacheTags(c, [
        ...contentListPageCacheTags(definition),
        ...contentListPageCacheTags(postContent.definition),
        contentAccessTag(definition.id),
      ]);
    }

    // A category the viewer may not see is left out, name and all.
    const scopes = new Map(
      names.map(({ id }) => [id, [{ family: family.id, scopeId: String(id) }]]),
    );
    const [flags, guest] = await Promise.all([
      flagsForAccessGroups(c, scopes),
      flagsForAccessGroups(c, scopes, CONTENT_ACCESS_GUEST),
    ]);
    const items: z.infer<typeof zodBlogCategorySummary>[] = [];
    for (const category of names) {
      const access = flags.get(category.id);
      if (!access?.canView) continue;
      const asGuest = guest.get(category.id);
      items.push({
        ...category,
        access,
        guestCanRead: asGuest?.canView === true && asGuest.canRead,
        articleCount: access.canRead
          ? (counts.byCategory[category.id] ?? 0)
          : 0,
      });
    }

    return c.json({ items, total: counts.total }, 200, {
      ...(!shareable ? { "Cache-Control": "private, no-store" } : {}),
      ...contentLocaleHeaders(resolved),
    });
  },
});
