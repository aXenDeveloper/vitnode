import type { Context } from "hono";

import { describe, expect, it, vi } from "vitest";

import { core_content_containers } from "@/database/content-containers";
import {
  BOARD,
  policyBoardRows,
  policyReplies,
  policyTopicRow,
  policyTopics,
} from "@/tests/content-policies";
import { createMemoryDb } from "@/tests/memory-db";

import type { ContentDatabase } from "../../server/service";
import type { AnyContentContainerDefinition } from "../types";

import {
  contentContainerScopeResources,
  expandContentContainerScope,
  loadContentRecordContainer,
  resolveContentRowContainer,
} from "./policy";

describe("contentContainerScopeResources", () => {
  it.each<[string, { id: number }[], string[]]>([
    ["no container", [], []],
    ["a top-level container", [{ id: 5 }], ["5", "5:tree"]],
    // Ancestors only as subtrees: a bare id never reaches a descendant.
    [
      "a nested container, with the subtree of every ancestor",
      [{ id: 5 }, { id: 3 }, { id: 1 }],
      ["5", "5:tree", "3:tree", "1:tree"],
    ],
  ])("covers %s", (_label, chain, expected) => {
    expect(contentContainerScopeResources(chain)).toEqual(expected);
  });
});

describe("expandContentContainerScope", () => {
  const CREATED = new Date("2026-09-01T10:00:00.000Z");
  const row = (
    id: number,
    definitionId: string,
    parentId: null | number = null,
  ) => ({
    createdAt: CREATED,
    definitionId,
    id,
    metadata: {},
    name: `Container ${id}`,
    parentId,
    pluginId: "@vitnode/forum",
    policies: {},
    position: 0,
    slug: `container-${id}`,
    updatedAt: CREATED,
  });

  // 1 ─┬─ 2 ── 3      5      (forum.forums)
  //    └─ 4
  // 10 ── 11                 (forum.sections)
  const db = createMemoryDb([
    [
      core_content_containers,
      [
        row(1, "forum.forums"),
        row(2, "forum.forums", 1),
        row(3, "forum.forums", 2),
        row(4, "forum.forums", 1),
        row(5, "forum.forums"),
        row(10, "forum.sections"),
        row(11, "forum.sections", 10),
      ],
    ],
  ]).db as unknown as ContentDatabase;

  it("passes `all` through", async () => {
    await expect(
      expandContentContainerScope(db, "forum.forums", "all"),
    ).resolves.toBe("all");
  });

  it.each<[string, string[], number[]]>([
    ["nothing", [], []],
    ["bare ids, without their descendants", ["2", "5"], [2, 5]],
    ["a subtree", ["2:tree"], [2, 3]],
    ["a subtree from the root", ["1:tree"], [1, 2, 3, 4]],
    ["ids and subtrees together, once each", ["3", "2:tree", "5"], [2, 3, 5]],
    ["a subtree that does not exist", ["99:tree"], []],
    ["a subtree in another collection", ["10:tree"], []],
    [
      "resource ids that are not container ids",
      ["", "abc", "0", "-1", "1.5", ":tree", "abc:tree"],
      [],
    ],
  ])("expands %s", async (_label, resources, expected) => {
    await expect(
      expandContentContainerScope(db, "forum.forums", resources),
    ).resolves.toEqual(expected);
  });
});

describe("loadContentRecordContainer", () => {
  const CREATED = new Date("2026-09-01T10:00:00.000Z");
  const row = (id: number, parentId: null | number = null) => ({
    createdAt: CREATED,
    definitionId: "forum.forums",
    id,
    metadata: {},
    name: `Container ${id}`,
    parentId,
    pluginId: "@vitnode/forum",
    policies: {},
    position: 0,
    slug: `container-${id}`,
    updatedAt: CREATED,
  });
  const definition = {
    id: "forum.forums",
  } as unknown as AnyContentContainerDefinition;

  const setup = (method: string) => {
    // 1 ── 2 ── 3
    const db = createMemoryDb([
      [core_content_containers, [row(1), row(2, 1), row(3, 2)]],
    ]).db as unknown as ContentDatabase;
    const select = vi.spyOn(db, "select");
    const c = {
      env: {},
      get: (key: string) => (key === "db" ? db : undefined),
      req: { method },
    } as unknown as Context;

    return { c, db, select };
  };

  it("walks a container's chain once per read request", async () => {
    const { c, db, select } = setup("GET");

    const first = await loadContentRecordContainer(db, definition, 3, c);
    const second = await loadContentRecordContainer(db, definition, 3, c);

    expect(second?.chain.map(entry => entry.id)).toEqual([3, 2, 1]);
    expect(second).toEqual(first);
    expect(select).toHaveBeenCalledTimes(3);
  });

  it("shares ancestors without mixing the chains or a missing container", async () => {
    const { c, db, select } = setup("GET");
    const chains = await Promise.all(
      [3, 1, 2, 99].map(async id =>
        (await loadContentRecordContainer(db, definition, id, c))?.chain.map(
          row => row.id,
        ),
      ),
    );
    expect(chains).toEqual([[3, 2, 1], [1], [2, 1], undefined]);
    expect(select).toHaveBeenCalledTimes(1);
  });

  it("splits concurrent reads at 500 without losing later results", async () => {
    const { c, db, select } = setup("GET");
    const ids = [...Array.from({ length: 500 }, (_, i) => i + 4), 1];
    const rows = await Promise.all(
      ids.map(async id => loadContentRecordContainer(db, definition, id, c)),
    );

    expect(rows.at(-1)?.chain.map(row => row.id)).toEqual([1]);
    expect(select).toHaveBeenCalledTimes(2);
  });

  it("walks it live on every call of a write", async () => {
    const { c, db, select } = setup("PATCH");

    await loadContentRecordContainer(db, definition, 3, c);
    await loadContentRecordContainer(db, definition, 3, c);

    expect(select).toHaveBeenCalledTimes(6);
  });
});

describe("inherited containers", () => {
  const setup = (method: string) => {
    const db = createMemoryDb([
      [core_content_containers, policyBoardRows()],
      [
        policyTopics.table,
        [policyTopicRow(10, BOARD.OPEN), policyTopicRow(11, BOARD.LOCKED)],
      ],
    ]).db as unknown as ContentDatabase;
    const values = { db, core: { contentModels: [{ model: policyTopics }] } };
    const c = {
      env: {},
      get: (key: keyof typeof values) => values[key],
      req: { method },
    } as unknown as Context;
    const lookup = async (topic: number, connection = db) =>
      (
        await resolveContentRowContainer(
          c,
          connection,
          policyReplies.definition,
          { topic },
        )
      )?.container.id;

    return { db, lookup, select: vi.spyOn(db, "select") };
  };

  it("reads distinct parents together, remembering missing and repeated parents for this request", async () => {
    const { lookup, select } = setup("GET");
    expect(
      await Promise.all([lookup(10), lookup(11), lookup(10), lookup(12)]),
    ).toEqual([BOARD.OPEN, BOARD.LOCKED, BOARD.OPEN, undefined]);
    await Promise.all([lookup(11), lookup(12)]);
    // One batch for the parents and one for both boards.
    expect(select).toHaveBeenCalledTimes(2);
  });

  it("reads a moved parent again in a separate transaction or during a write", async () => {
    const read = setup("GET");
    expect(await read.lookup(10)).toBe(BOARD.OPEN);
    const tx = setup("POST");
    await tx.db.update(policyTopics.table).set({ board: BOARD.LOCKED });
    expect(await read.lookup(10, tx.db)).toBe(BOARD.LOCKED);
    expect(await tx.lookup(10)).toBe(BOARD.LOCKED);
    await tx.db.update(policyTopics.table).set({ board: BOARD.APPROVE });
    expect(await tx.lookup(10)).toBe(BOARD.APPROVE);
  });
});
