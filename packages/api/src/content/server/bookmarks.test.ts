import type { Table } from "drizzle-orm";

import { describe, expect, it } from "vitest";

import { core_content_bookmarks } from "@/database/content-bookmarks";
import { createMemoryDb } from "@/tests/memory-db";

import type { AnyContentTypeDefinition } from "../types";
import type { ContentDatabase } from "./service";

import { deleteContentBookmarks } from "./bookmarks";

const SAVED = new Date("2026-10-01T10:00:00.000Z");
const row = (userId: number, contentTypeId: string, itemId: string) => ({
  contentTypeId,
  createdAt: SAVED,
  itemId,
  userId,
});

const world = () =>
  createMemoryDb([
    [
      core_content_bookmarks,
      [
        row(1, "forum.topic", "9"),
        row(2, "forum.topic", "9"),
        row(1, "forum.topic", "10"),
        // The same key under another type is another record.
        row(1, "blog.post", "9"),
      ],
    ],
  ] as [Table, readonly object[]][]);

const definition = (enabled: boolean) =>
  ({
    bookmarks: enabled
      ? { enabled, imageField: null, pathTemplate: null, titleField: "title" }
      : { enabled },
    id: "forum.topic",
  }) as unknown as AnyContentTypeDefinition;

describe("deleteContentBookmarks", () => {
  it("removes every member's save of the deleted record, and nothing else", async () => {
    const memory = world();

    await deleteContentBookmarks(
      memory.db as unknown as ContentDatabase,
      definition(true),
      9,
    );

    expect(
      memory
        .rows(core_content_bookmarks)
        .map(saved => `${saved.userId}:${saved.contentTypeId}:${saved.itemId}`),
    ).toEqual(["1:forum.topic:10", "1:blog.post:9"]);
  });

  it("leaves the table alone for a type without bookmarks", async () => {
    const memory = world();

    await deleteContentBookmarks(
      memory.db as unknown as ContentDatabase,
      definition(false),
      9,
    );

    expect(memory.rows(core_content_bookmarks)).toHaveLength(4);
  });
});
