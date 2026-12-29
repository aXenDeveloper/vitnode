import { expect, it } from "vitest";

import type { BlogArticleItem } from "./post-article";

import { applyBlogLivePreview } from "./post-preview";

const person = (id: number, name: string) => ({
  avatarColor: "#fff",
  avatarUrl: null,
  id,
  name,
  nameCode: name,
  role: { color: null, prefix: null },
});

const item: BlogArticleItem = {
  authorId: [person(1, "saved"), person(2, "second"), person(2, "duplicate")],
  categoryId: [],
  content: { content: [], type: "doc" },
  coverImage: null,
  coverImageAlt: null,
  id: 1,
  publishedAt: null,
  title: "Saved title",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

it("keeps author order and repeats, preferring the first live match to saved names", () => {
  const preview = applyBlogLivePreview(item, {
    locale: "pl",
    references: {
      files: [],
      people: [person(1, "updated"), person(1, "other")],
    },
    values: {
      authorId: [2, 1, "2", 3, 1],
      title: [{ languageCode: "en", value: "Fallback title" }],
    },
  });
  expect(preview.authorId.map(author => author.name)).toEqual([
    "second",
    "updated",
    "updated",
  ]);
  expect(preview.title).toBe("Fallback title");
});

it("distinguishes an omitted author selection from a cleared selection", () => {
  const live = { locale: "en", references: { files: [], people: [] } };
  expect(applyBlogLivePreview(item, { ...live, values: {} }).authorId).toBe(
    item.authorId,
  );
  expect(
    applyBlogLivePreview(item, { ...live, values: { authorId: [] } }).authorId,
  ).toEqual([]);
});
