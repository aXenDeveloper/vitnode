import { describe, expect, it } from "vitest";

import type { ContentDatabase } from "../../server/service";

import {
  core_content_tags,
  core_tag_aliases,
  core_tags,
} from "../../../database/tags";
import { createMemoryDb } from "../../../tests/memory-db";
import { canonicalContentTagIds } from "./associations";
import {
  ContentTagError,
  createContentTag,
  moveMergedContentTags,
  renameContentTag,
  resolveContentTagSlugs,
  setContentTagArchived,
  startContentTagMerge,
} from "./vocabulary";

const vocabulary = () => {
  const memory = createMemoryDb([
    [core_tags, []],
    [core_tag_aliases, []],
    [core_content_tags, []],
  ]);

  return { db: memory.db as unknown as ContentDatabase, memory };
};

const create = async (db: ContentDatabase, label: string) => {
  const {
    id,
    label: saved,
    slug,
  } = (await createContentTag(db, { label, userId: null })).tag;

  return { id, label: saved, slug };
};

describe("createContentTag", () => {
  it("reuses the tag a normalized variant names", async () => {
    const { db } = vocabulary();
    const first = await createContentTag(db, {
      label: "PostgreSQL",
      userId: 1,
    });
    const again = await createContentTag(db, {
      label: "  postgresql ",
      userId: 2,
    });

    expect(first.created).toBe(true);
    expect(again.created).toBe(false);
    expect(again.tag.id).toBe(first.tag.id);
  });

  it("gives punctuation variants their own tags and slugs", async () => {
    const { db } = vocabulary();
    const slugs: string[] = [];
    for (const label of ["C", "C++", "C#", ".NET"]) {
      slugs.push((await create(db, label)).slug);
    }

    expect(slugs).toEqual(["c", "c-plus-plus", "c-sharp", "dot-net"]);
  });

  it("numbers a slug collision in creation order", async () => {
    const { db } = vocabulary();

    expect((await create(db, "C/C++")).slug).toBe("c-c-plus-plus");
    expect((await create(db, "C C++")).slug).toBe("c-c-plus-plus-2");
  });

  it("refuses an empty or too long label", async () => {
    const { db } = vocabulary();

    await expect(create(db, "   ")).rejects.toBeInstanceOf(ContentTagError);
    await expect(create(db, "x".repeat(41))).rejects.toMatchObject({
      code: "TAG_INVALID_LABEL",
      status: 400,
    });
  });
});

describe("renameContentTag", () => {
  it("keeps the old slug as an alias that still resolves", async () => {
    const { db } = vocabulary();
    const tag = await create(db, "Pourover");
    const { tag: renamed } = await renameContentTag(db, {
      id: tag.id,
      label: "Pour-over",
    });

    expect(renamed.slug).toBe("pour-over");
    expect(await resolveContentTagSlugs(db, ["pourover"])).toEqual({
      missing: [],
      tags: [renamed],
    });
  });

  it("refuses the label of another tag", async () => {
    const { db } = vocabulary();
    await create(db, "Espresso");
    const other = await create(db, "Ristretto");

    await expect(
      renameContentTag(db, { id: other.id, label: "ESPRESSO" }),
    ).rejects.toMatchObject({ code: "TAG_DUPLICATE", status: 409 });
  });
});

describe("resolveContentTagSlugs", () => {
  it("reports unknown and archived slugs as missing, in request order", async () => {
    const { db } = vocabulary();
    const espresso = await create(db, "Espresso");
    const decaf = await create(db, "Decaf");
    await setContentTagArchived(db, { archived: true, id: decaf.id });

    expect(
      await resolveContentTagSlugs(db, ["nope", "espresso", "decaf"]),
    ).toEqual({ missing: ["nope", "decaf"], tags: [espresso] });
  });

  it("follows a merge to the target and lists it once", async () => {
    const { db } = vocabulary();
    const source = await create(db, "Pourover");
    const target = await create(db, "Pour-over");
    await startContentTagMerge(db, {
      sourceId: source.id,
      targetId: target.id,
    });

    expect(await resolveContentTagSlugs(db, ["pourover", "pour-over"])).toEqual(
      { missing: [], tags: [target] },
    );
  });
});

describe("merging", () => {
  it.each([["into itself", (a: number) => ({ sourceId: a, targetId: a })]])(
    "refuses a merge %s",
    async (_name, args) => {
      const { db } = vocabulary();
      const tag = await create(db, "Espresso");

      await expect(
        startContentTagMerge(db, args(tag.id)),
      ).rejects.toMatchObject({ code: "TAG_INVALID_MERGE" });
    },
  );

  it("refuses a second merge of the same tag and a merge into a merged one", async () => {
    const { db } = vocabulary();
    const a = await create(db, "A");
    const b = await create(db, "B");
    const c = await create(db, "C");
    await startContentTagMerge(db, { sourceId: a.id, targetId: b.id });

    await expect(
      startContentTagMerge(db, { sourceId: a.id, targetId: c.id }),
    ).rejects.toMatchObject({ code: "TAG_INVALID_MERGE" });
    await expect(
      startContentTagMerge(db, { sourceId: c.id, targetId: a.id }),
    ).rejects.toMatchObject({ code: "TAG_INVALID_MERGE" });
  });

  it("moves associations in bounded, idempotent batches without duplicates", async () => {
    const { db, memory } = vocabulary();
    const source = await create(db, "Pourover");
    const target = await create(db, "Pour-over");
    const rows = (item: string, tagId: number, position: number) => ({
      contentTypeId: "forum.topic",
      itemId: item,
      position,
      tagId,
    });
    await db
      .insert(core_content_tags)
      .values([
        rows("1", source.id, 0),
        rows("2", source.id, 1),
        rows("2", target.id, 0),
        rows("3", source.id, 0),
      ]);
    await startContentTagMerge(db, {
      sourceId: source.id,
      targetId: target.id,
    });

    const first = await moveMergedContentTags(db, {
      limit: 2,
      sourceId: source.id,
    });
    const second = await moveMergedContentTags(db, {
      limit: 2,
      sourceId: source.id,
    });
    const retry = await moveMergedContentTags(db, {
      limit: 2,
      sourceId: source.id,
    });

    expect([first.hasMore, first.items.length]).toEqual([true, 2]);
    expect([second.hasMore, second.items.length]).toEqual([false, 1]);
    expect(retry).toEqual({ hasMore: false, items: [] });
    const left = memory.rows(core_content_tags);
    expect(left.every(row => row.tagId === target.id)).toBe(true);
    expect(
      left
        .map(row => String(row.itemId))
        .toSorted((a, b) => a.localeCompare(b)),
    ).toEqual(["1", "2", "3"]);
  });

  it("restores a merged id as its target and an archived one as nothing", async () => {
    const { db } = vocabulary();
    const a = await create(db, "A");
    const b = await create(db, "B");
    const c = await create(db, "C");
    await startContentTagMerge(db, { sourceId: a.id, targetId: b.id });
    await startContentTagMerge(db, { sourceId: b.id, targetId: c.id });
    const archived = await create(db, "Archived");
    await setContentTagArchived(db, { archived: true, id: archived.id });

    expect(
      await canonicalContentTagIds(db, [a.id, b.id, c.id, archived.id, 404]),
    ).toEqual(
      new Map([
        [404, null],
        [a.id, c.id],
        [archived.id, null],
        [b.id, c.id],
        [c.id, c.id],
      ]),
    );
  });
});
