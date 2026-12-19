import { expect, it } from "vitest";

import { blogIndexCategories } from "./blog-queries";
import { postCategories } from "./post-categories";

const category = (id: number, canComment = true) => ({
  access: {
    canComment,
    canDownloadAttachments: true,
    canRead: true,
    canView: true,
  },
  articleCount: 1,
  color: null,
  guestCanRead: true,
  id,
  name: "News",
  slug: "news",
  slugs: { en: "news" },
});

it("sends only article labels in article order and ignores unrelated restrictions", () => {
  expect(
    postCategories([3, 1], [category(1), category(2, false), category(3)]),
  ).toStrictEqual({
    canComment: true,
    categories: [3, 1].map(id => ({
      color: null,
      id,
      name: "News",
      slug: "news",
    })),
  });
});

it("blocks commenting for a missing or restricted category and retains available labels", () => {
  const items = [category(1), category(2, false)];
  expect(postCategories([1, 2], items).canComment).toBe(false);
  const missing = postCategories([3, 1], items);
  expect(missing.canComment).toBe(false);
  expect(missing.categories.map(item => item.id)).toEqual([1]);
  expect(postCategories([], items)).toEqual({
    canComment: true,
    categories: [],
  });
});

it("uses the last category with a matching id even for a single label", () => {
  const items = [category(1), { ...category(1, false), name: "Restricted" }];
  expect(postCategories([1], items)).toEqual({
    canComment: false,
    categories: [{ color: null, id: 1, name: "Restricted", slug: "news" }],
  });
  expect(postCategories([2], items)).toEqual({
    canComment: false,
    categories: [],
  });
});

it("keeps locked categories visible without sending every locale to the index", () => {
  const locked = category(1);
  locked.access.canRead = false;
  locked.articleCount = 0;
  const items = [locked, category(2)];
  const index = blogIndexCategories({ items, total: 1 });

  expect(index).toStrictEqual({
    items: [
      {
        access: { canRead: false },
        articleCount: 0,
        color: null,
        guestCanRead: true,
        id: 1,
        name: "News",
        slug: "news",
      },
      {
        access: { canRead: true },
        articleCount: 1,
        color: null,
        guestCanRead: true,
        id: 2,
        name: "News",
        slug: "news",
      },
    ],
    total: 1,
  });
  expect(locked.slugs).toEqual({ en: "news" });
});
