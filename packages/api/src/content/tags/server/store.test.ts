import { describe, expect, it } from "vitest";

import type { ContentAdvancedStore } from "../../server/advanced-store";
import type { ContentDatabase } from "../../server/service";
import type { AnyContentTypeDefinition } from "../../types";

import { core_content_tags, core_tags } from "../../../database/tags";
import { createMemoryDb } from "../../../tests/memory-db";
import { prepareCollectionWrite } from "../../server/advanced-store";
import { ContentTagAssignmentError } from "./associations";
import { withContentTagsStore } from "./store";

const definition = {
  id: "forum.topic",
  tags: { allowCreate: false, enabled: true, max: 5 },
} as AnyContentTypeDefinition;

// A content type with no collections of its own.
const inner = {
  enabled: false,
  fields: [],
} as unknown as ContentAdvancedStore;

const setup = (statuses: Record<number, "active" | "archived" | "merged">) => {
  const memory = createMemoryDb([
    [
      core_tags,
      Object.entries(statuses).map(([id, status]) => ({
        id: Number(id),
        key: `tag-${id}`,
        label: `Tag ${id}`,
        mergedIntoId: status === "merged" ? 1 : null,
        slug: `tag-${id}`,
        status,
      })),
    ],
    [core_content_tags, []],
  ]);
  const db = memory.db as unknown as ContentDatabase;
  const store = withContentTagsStore(inner, definition);
  const write = async (patch: Record<string, unknown>) => {
    const prepared = await prepareCollectionWrite(store, db, 7, patch);
    await prepared.apply();

    return prepared.fields;
  };
  const tagsOf = async () => (await store.load(7, db, ["tags"])).tags;

  return { db, memory, store, tagsOf, write };
};

describe("withContentTagsStore", () => {
  it("leaves a content type without tags alone", () => {
    expect(
      withContentTagsStore(inner, {
        ...definition,
        tags: { allowCreate: false, enabled: false, max: 0 },
      }),
    ).toBe(inner);
  });

  it("saves, reorders, keeps on omission and clears with an empty list", async () => {
    const { tagsOf, write } = setup({ 1: "active", 2: "active", 3: "active" });

    expect(await write({ tags: [2, 1] })).toEqual(["tags"]);
    expect(await tagsOf()).toEqual([2, 1]);
    expect(await write({ tags: [1, 2] })).toEqual(["tags"]);
    expect(await tagsOf()).toEqual([1, 2]);
    // An update without `tags` is not a tag change.
    expect(await write({ title: "Renamed" })).toEqual([]);
    expect(await write({ tags: [1, 2] })).toEqual([]);
    expect(await tagsOf()).toEqual([1, 2]);
    expect(await write({ tags: [] })).toEqual(["tags"]);
    expect(await tagsOf()).toEqual([]);
  });

  it.each([
    ["an unknown id", [1, 404], [404]],
    ["an archived tag", [3], [3]],
    ["a merged tag", [2], [2]],
  ])("refuses %s and writes nothing", async (_name, tags, ids) => {
    const { memory, write } = setup({
      1: "active",
      2: "merged",
      3: "archived",
    });

    await expect(write({ tags })).rejects.toMatchObject({
      field: "tags",
      ids,
    });
    await expect(write({ tags })).rejects.toBeInstanceOf(
      ContentTagAssignmentError,
    );
    expect(memory.rows(core_content_tags)).toEqual([]);
  });

  it("keeps associations with archived tags when the active set changes", async () => {
    const { memory, tagsOf, write } = setup({ 1: "active", 3: "archived" });
    await write({ tags: [1] });
    await (memory.db as unknown as ContentDatabase)
      .insert(core_content_tags)
      .values({
        contentTypeId: "forum.topic",
        itemId: "7",
        position: 1,
        tagId: 3,
      });

    await write({ tags: [] });

    expect(await tagsOf()).toEqual([]);
    expect(memory.rows(core_content_tags).map(row => row.tagId)).toEqual([3]);
  });

  it("restores a merged tag as its target and reports an archived one", async () => {
    const { db, store } = setup({ 1: "active", 2: "merged", 3: "archived" });

    expect(await store.prepareRestore(db, 7, { tags: [2, 1, 3] })).toEqual({
      missingRelations: [{ field: "tags", ids: [3] }],
      patch: { tags: [1] },
    });
  });
});
