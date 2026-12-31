import { describe, expect, it } from "vitest";

import type { ContentBookmarkPosition } from "./bookmarks";

import { collectContentBookmarkPage } from "./bookmark-page";

const keyOf = (row: ContentBookmarkPosition) =>
  `${row.contentTypeId}:${row.itemId}`;

/**
 * A member's bookmarks in list order (newest first, then type and id
 * descending), read the way the store reads them: strictly after a position.
 */
const listOf = (rows: ContentBookmarkPosition[]) => {
  const order = rows.map(keyOf);
  const reads: number[] = [];
  const resolves: number[] = [];

  return {
    read: async (after: ContentBookmarkPosition | null, limit: number) => {
      reads.push(limit);
      const start = after ? order.indexOf(keyOf(after)) + 1 : 0;

      return await Promise.resolve(rows.slice(start, start + limit));
    },
    reads,
    resolver:
      (readable: (row: ContentBookmarkPosition) => boolean) =>
      async (batch: ContentBookmarkPosition[]) => {
        resolves.push(batch.length);

        return await Promise.resolve(
          new Map(batch.filter(readable).map(row => [keyOf(row), keyOf(row)])),
        );
      },
    resolves,
  };
};

// Three saves share one timestamp: the tuple, not the time, orders them.
const SAME = "2026-12-01 10:00:00.123456";
const ROWS: ContentBookmarkPosition[] = [
  { contentTypeId: "forum.topic", createdAt: SAME, itemId: "9" },
  { contentTypeId: "forum.topic", createdAt: SAME, itemId: "12" },
  { contentTypeId: "blog.post", createdAt: SAME, itemId: "4" },
  ...Array.from({ length: 9 }, (_, index) => ({
    contentTypeId: "forum.topic",
    createdAt: `2026-11-${String(20 - index).padStart(2, "0")} 08:00:00`,
    itemId: String(100 + index),
  })),
];

const pageThrough = async (
  readable: (row: ContentBookmarkPosition) => boolean,
  options: { batch: number; first: number; rounds: number },
) => {
  const list = listOf(ROWS);
  const pages: string[][] = [];
  let after: ContentBookmarkPosition | null = null;
  for (let guard = 0; guard < 50; guard++) {
    const page: { cards: string[]; next: ContentBookmarkPosition | null } =
      await collectContentBookmarkPage({
        ...options,
        after,
        read: list.read,
        resolve: list.resolver(readable),
      });
    pages.push(page.cards);
    if (!page.next) return { list, pages };
    after = page.next;
  }

  throw new Error("The pages never ended.");
};

describe("collectContentBookmarkPage", () => {
  it("walks every readable save once across pages, ties included", async () => {
    const { pages } = await pageThrough(() => true, {
      batch: 4,
      first: 5,
      rounds: 3,
    });

    expect(pages.flat()).toEqual(ROWS.map(keyOf));
    expect(pages.map(page => page.length)).toEqual([5, 5, 2]);
  });

  it("skips saves the member can no longer read without counting them", async () => {
    const readable = (row: ContentBookmarkPosition) =>
      row.contentTypeId === "blog.post" || row.itemId === "108";
    const { pages } = await pageThrough(readable, {
      batch: 3,
      first: 2,
      rounds: 2,
    });

    expect(pages.flat()).toEqual(["blog.post:4", "forum.topic:108"]);
    // A page can come back empty while more saves follow; it still moves on.
    expect(pages.some(page => page.length === 0)).toBe(true);
  });

  it("bounds the rows one page reads, however sparse access is", async () => {
    const list = listOf(ROWS);
    const page = await collectContentBookmarkPage({
      after: null,
      batch: 2,
      first: 10,
      read: list.read,
      resolve: list.resolver(() => false),
      rounds: 3,
    });

    expect(page.cards).toEqual([]);
    expect(list.reads).toEqual([2, 2, 2]);
    // One resolve per batch, never per row.
    expect(list.resolves).toEqual([2, 2, 2]);
    expect(page.next).toEqual(ROWS[5]);
  });

  it("ends on a page that fills exactly with the last save", async () => {
    const list = listOf(ROWS.slice(0, 3));
    const page = await collectContentBookmarkPage({
      after: null,
      batch: 5,
      first: 3,
      read: list.read,
      resolve: list.resolver(() => true),
    });

    expect(page.cards).toHaveLength(3);
    expect(page.next).toBeNull();
  });

  it("continues after the last card when a full page stops inside a batch", async () => {
    const list = listOf(ROWS);
    const page = await collectContentBookmarkPage({
      after: null,
      batch: 10,
      first: 2,
      read: list.read,
      resolve: list.resolver(() => true),
    });

    expect(page.cards).toEqual([keyOf(ROWS[0]), keyOf(ROWS[1])]);
    expect(page.next).toEqual(ROWS[1]);
  });
});
