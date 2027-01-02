import type { SetupKit, SetupPost, SetupSite } from "@vitnode/api/setup";
import type { z } from "zod";

import { defineSetup } from "@vitnode/api/setup";
import { openAsBlob } from "node:fs";
import { basename, extname } from "node:path";

import {
  BLOG_POST_DEFAULT_LOCALE,
  blogCommentRef,
  blogPostRef,
} from "./content/refs";

const TITLE_MIN_LENGTH = 3;
const TITLE_MAX_LENGTH = 255;
const DEFAULT_CATEGORY = "News";

const COVER_TYPES: Readonly<Record<string, string>> = {
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

type Article = SetupPost & {
  body: string;
  category?: string;
  cover?: string;
  title: string;
};

const articlesSchema = (kit: SetupKit): z.ZodType<Article[]> =>
  kit.list(
    kit.post({
      body: kit.text(),
      category: kit.text({ max: 255 }).optional(),
      cover: kit.upload.optional(),
      title: kit.text({ max: TITLE_MAX_LENGTH, min: TITLE_MIN_LENGTH }),
    }),
    "title",
  );

interface Row<Values> {
  id: number;
  localizedValues: null | Values;
}

const CATEGORIES = "/admin/content/categories";
const POSTS = "/admin/content/posts";

const same = (a: string | undefined, b: string): boolean =>
  a?.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * The same text for the language the blog always needs and the site's own, so
 * every reader gets the article whichever of them they use.
 */
const translationsOf = (site: SetupSite, values: Record<string, unknown>) =>
  [...new Set([BLOG_POST_DEFAULT_LOCALE, site.locale])].map(locale => ({
    locale,
    values,
  }));

const writeCategory = async (
  site: SetupSite,
  name: string,
): Promise<number | undefined> =>
  site.once({
    find: async () => {
      const rows = await site.adminRows<Row<{ name?: string }>>(CATEGORIES);

      return rows.find(({ localizedValues }) =>
        same(localizedValues?.name, name),
      )?.id;
    },
    key: ["category", name],
    noun: "category",
    write: async () => {
      const { id } = await site.admin.send<{ id: number }>(
        `${CATEGORIES}/localized`,
        {
          body: { translations: translationsOf(site, { name }), values: {} },
          what: `category ${name}`,
        },
      );

      return id;
    },
  });

const uploadCover = async (site: SetupSite, path: string): Promise<number> => {
  const form = new FormData();
  const type = COVER_TYPES[extname(path).toLowerCase()];
  form.append(
    "file",
    await openAsBlob(path, type === undefined ? {} : { type }),
    basename(path),
  );
  const { id } = await site.admin.send<{ id: number }>(
    `${POSTS}/uploads/coverImage`,
    { form, what: `cover ${basename(path)}` },
  );

  return id;
};

const createArticle = async (
  site: SetupSite,
  { body, by, category = DEFAULT_CATEGORY, cover, title }: Article,
): Promise<number> => {
  const what = `article "${title}"`;
  const categoryId = await writeCategory(site, category);
  const coverImage =
    cover === undefined ? undefined : await uploadCover(site, cover);
  const { id } = await site.admin.send<{ id: number }>(`${POSTS}/localized`, {
    body: {
      translations: translationsOf(site, {
        content: site.richText(body),
        title,
      }),
      values: {
        authorId: [site.userId(by)],
        categoryId: categoryId === undefined ? [] : [categoryId],
        ...(coverImage === undefined ? {} : { coverImage }),
      },
    },
    what,
  });
  await site.admin.send(`${POSTS}/${String(id)}/publish`, { body: {}, what });

  return id;
};

const writeArticle = async (
  site: SetupSite,
  article: Article,
): Promise<void> => {
  const id = await site.once({
    find: async () => {
      const rows = await site.adminRows<Row<{ title?: string }>>(POSTS, {
        search: article.title,
      });

      return rows.find(({ localizedValues }) =>
        same(localizedValues?.title, article.title),
      )?.id;
    },
    key: ["article", article.title],
    noun: "article",
    write: async () => createArticle(site, article),
  });
  if (id === undefined) return;

  await site.discuss({
    comments: article.comments,
    contentTypeId: blogCommentRef.id,
    on: { article: id },
  });
  await site.react({ contentTypeId: blogPostRef.id, id }, article.reactions);
};

/** The `blog` section of the file `vitnode setup` reads. */
export default defineSetup({
  description:
    "list of { title, body, category, cover, by, comments, reactions }. cover is the path of an image",
  example: `
blog:
  - title: We are open
    category: News
    body: |
      ## Come and visit

      The first visitors get a **free coffee**.
    comments:
      - Leo: See you there!
    reactions: [Maya]
`,
  key: "blog",
  run: async (site, articles) => {
    // The newest article is on top, so the file's first one goes last.
    for (const article of articles.toReversed()) {
      await writeArticle(site, article);
    }
    site.link("Blog", "/blog");
  },
  schema: articlesSchema,
});
