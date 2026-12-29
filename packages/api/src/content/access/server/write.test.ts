import { afterEach, describe, expect, it, vi } from "vitest";

import type { ContentDatabase } from "@/content/server/service";

import { CONTENT_SYSTEM_ACTOR } from "@/content/server/actor";
import { core_audit_logs } from "@/database/audit";
import {
  core_content_access_rule_roles,
  core_content_access_rules,
} from "@/database/content-access";
import { core_content_containers } from "@/database/content-containers";
import {
  configurePageCacheStore,
  resetPageCacheStore,
} from "@/page-cache/store.server";
import {
  ACCESS_PLUGIN_ID,
  type AccessWorld,
  type AccessWorldOptions,
  BOARD,
  CATEGORY,
  createAccessWorld,
  ROLE,
  testAccessBoards,
  testAccessCategoryContentType,
  testAccessReplyContentType,
  testAccessTopicContentType,
} from "@/tests/content-access";

import type { ContentAccessScopeRules } from "../policy";
import type { ContentAccessFamily } from "./families";
import type { ContentAccessRulesTarget } from "./write";

import { loadContentAccessFamilyState } from "./families";
import { expireContentAccessFamily } from "./invalidate";
import { setContentAccessRules } from "./write";

const INHERITED: ContentAccessScopeRules = {
  comment: "inherit",
  create: "inherit",
  downloadAttachments: "inherit",
  read: "inherit",
  view: "inherit",
};
/** What the world stores for this board. */
const MEMBERS: ContentAccessScopeRules = {
  ...INHERITED,
  view: { mode: "members" },
};
const VIP: ContentAccessScopeRules = {
  ...INHERITED,
  view: { mode: "roles", roleIds: [ROLE.VIP] },
};
const membersBoard = { family: testAccessBoards.id, scopeId: BOARD.MEMBERS };

const boards: ContentAccessFamily = {
  container: testAccessBoards,
  defaults: testAccessBoards.access.defaults,
  id: testAccessBoards.id,
  kind: "container",
  pluginId: ACCESS_PLUGIN_ID,
};

/** A container beside the boards, in a collection of its own. */
const ELSEWHERE = 60;

const harness = async (options?: AccessWorldOptions) => {
  const world: AccessWorld = await createAccessWorld(options);
  const c = world.contextFor();
  const { db } = world.memory;
  await db.insert(core_content_containers).values({
    definitionId: "test.elsewhere",
    id: ELSEWHERE,
    name: "Elsewhere",
    pluginId: ACCESS_PLUGIN_ID,
    slug: "elsewhere",
  });
  const stored = () => [
    world.memory.rows(core_content_access_rules),
    world.memory.rows(core_content_access_rule_roles),
    world.memory.rows(core_audit_logs),
  ];
  const set = async (
    rules: ContentAccessScopeRules,
    expected: ContentAccessScopeRules | null,
    target: ContentAccessRulesTarget = membersBoard,
  ) =>
    await db.transaction(
      async tx =>
        await setContentAccessRules(c, tx as ContentDatabase, target, rules, {
          actor: CONTENT_SYSTEM_ACTOR,
          expected,
        }),
    );

  return { c, db, set, stored, world };
};

afterEach(() => {
  resetPageCacheStore();
});

describe("setContentAccessRules", () => {
  it("replaces the rules the caller knows, by the system and quietly", async () => {
    const { set, world } = await harness();

    await expect(set(VIP, MEMBERS)).resolves.toEqual({
      changedActions: ["view"],
      maintenance: {
        contentTypeId: testAccessBoards.id,
        itemId: String(BOARD.MEMBERS),
        pluginId: ACCESS_PLUGIN_ID,
        v: 1,
        work: ["access"],
      },
      status: "applied",
    });

    const { rules } = await loadContentAccessFamilyState(
      world.contextFor(),
      boards,
    );
    expect(rules.get(String(BOARD.MEMBERS))).toEqual({
      view: VIP.view,
    });
    expect(world.memory.rows(core_audit_logs)).toMatchObject([
      { action: "content.access_updated", actorType: "system" },
    ]);
    expect(world.emitted).toEqual([]);
  });

  it.each([
    ["with the rules it wrote last", MEMBERS],
    ["without knowing them", null],
  ])("writes nothing when repeated %s", async (_, expected) => {
    const { set, stored } = await harness();
    const before = stored();

    await expect(set(MEMBERS, expected)).resolves.toEqual({
      status: "unchanged",
    });
    expect(stored()).toEqual(before);
  });

  it.each([
    ["somebody changed them", VIP],
    ["it thought there were none", null],
  ])("keeps what is stored when %s", async (_, expected) => {
    const { set, stored } = await harness();
    const before = stored();

    await expect(set(INHERITED, expected)).resolves.toEqual({
      current: MEMBERS,
      status: "conflict",
    });
    expect(stored()).toEqual(before);
  });

  it("takes null for a scope without rules, also one of content", async () => {
    const { set } = await harness({ rules: {} });

    for (const target of [
      membersBoard,
      {
        family: testAccessCategoryContentType.id,
        scopeId: CATEGORY.VIP,
      },
    ]) {
      await expect(set(VIP, null, target)).resolves.toMatchObject({
        status: "applied",
      });
    }
  });

  it.each<[string, ContentAccessRulesTarget, unknown, object]>([
    [
      "an unknown scope",
      { ...membersBoard, scopeId: 99 },
      VIP,
      { code: "notFound" },
    ],
    [
      "a board of another collection",
      { ...membersBoard, scopeId: ELSEWHERE },
      VIP,
      { code: "notFound" },
    ],
    [
      "an id that isn't written as one",
      { ...membersBoard, scopeId: "02" },
      VIP,
      { code: "notFound" },
    ],
    [
      "an unknown collection",
      { family: "test.nothing", scopeId: 1 },
      VIP,
      { code: "notFound" },
    ],
    ["a missing action", membersBoard, {}, { code: "invalidAccess" }],
    [
      "an unknown role",
      membersBoard,
      { ...VIP, view: { mode: "roles", roleIds: [99] } },
      { code: "unknownRole", roleIds: [99] },
    ],
    [
      "downloads nothing can restrict",
      membersBoard,
      { ...MEMBERS, downloadAttachments: { mode: "members" } },
      { code: "unsupportedStorage" },
    ],
  ])("refuses %s, and lets the caller go on", async (...given) => {
    const [, target, rules, refusal] = given;
    const { c, db, stored } = await harness({ privateStorage: false });
    const before = stored();

    await db.transaction(async tx => {
      const run = async (to: ContentAccessRulesTarget, next: unknown) =>
        await setContentAccessRules(
          c,
          tx as ContentDatabase,
          to,
          next as ContentAccessScopeRules,
          { actor: CONTENT_SYSTEM_ACTOR, expected: MEMBERS },
        );
      await expect(run(target, rules)).rejects.toMatchObject({
        name: "ContentAccessRulesError",
        ...refusal,
      });
      await expect(run(membersBoard, MEMBERS)).resolves.toEqual({
        status: "unchanged",
      });
    });

    expect(stored()).toEqual(before);
  });

  it("goes with the caller's transaction", async () => {
    const { c, db, stored } = await harness();
    const before = stored();

    await expect(
      db.transaction(async tx => {
        await setContentAccessRules(
          c,
          tx as ContentDatabase,
          membersBoard,
          VIP,
          { actor: CONTENT_SYSTEM_ACTOR, expected: MEMBERS },
        );
        throw new Error("the host failed");
      }),
    ).rejects.toThrow("the host failed");

    expect(stored()).toEqual(before);
  });
});

describe("reading a collection's scopes and rules", () => {
  it("asks once, so a new board is never seen without its rules", async () => {
    const { world } = await harness();
    const select = vi.spyOn(world.memory.db, "select");

    const { parents, rules } = await loadContentAccessFamilyState(
      world.contextFor(),
      boards,
    );

    expect(select).toHaveBeenCalledOnce();
    expect(parents.get(String(BOARD.VIP))).toBe(String(BOARD.MEMBERS));
    expect(parents.size).toBe(Object.keys(BOARD).length);
    expect(rules.get(String(BOARD.READERS))).toEqual({
      downloadAttachments: { mode: "roles", roleIds: [ROLE.VIP] },
      read: { mode: "members" },
    });
    expect(rules.has(String(BOARD.OPEN))).toBe(false);
  });
});

describe("expiring what a collection decides", () => {
  const cachePages = (failure?: Error) => {
    const set = vi.fn(async (_key: string) => {
      if (failure) throw failure;

      return await Promise.resolve();
    });
    configurePageCacheStore({ tags: { set } } as never, { maxLifetime: 60 });

    return () => set.mock.calls.map(([key]) => key).join(" ");
  };

  it("reaches what is filed in it, and what answers that", async () => {
    const { c } = await harness();
    const expired = cachePages();

    await expireContentAccessFamily(c, boards, { strict: true });

    for (const { id } of [
      testAccessBoards,
      testAccessTopicContentType,
      testAccessReplyContentType,
    ]) {
      expect(expired()).toContain(id);
    }
    expect(expired()).not.toContain(testAccessCategoryContentType.id);
  });

  it("fails only for work that is repeated", async () => {
    const { c } = await harness();
    const failure = new Error("cache down");
    cachePages(failure);

    await expect(expireContentAccessFamily(c, boards)).resolves.toBeUndefined();
    await expect(
      expireContentAccessFamily(c, boards, { strict: true }),
    ).rejects.toBe(failure);
  });
});
