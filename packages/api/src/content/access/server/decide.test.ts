import { and, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { createContentModel } from "@/content/server/model";
import { core_content_containers } from "@/database/content-containers";
import { core_users_secondary_roles } from "@/database/users";
import {
  accessCategories,
  accessTopics,
  BOARD,
  CATEGORY,
  createAccessWorld,
  ROLE,
  testAccessBoards,
  testAccessCategoryContentType,
  TOPIC,
  USER,
} from "@/tests/content-access";

import {
  contentAccessFlagsForScopes,
  createContentAccess,
  decideContentAccessForScopes,
  flagsForAccessGroups,
} from "./decide";

const FAMILY = testAccessCategoryContentType.id;

describe("a record in several scopes", () => {
  const scopes = (...ids: number[]) =>
    ids.map(id => ({ family: FAMILY, scopeId: String(id) }));

  it.each([
    [null, [CATEGORY.MEMBERS], false],
    [USER.MEMBER, [CATEGORY.MEMBERS], true],
    [USER.MEMBER, [CATEGORY.VIP], false],
    // Allowed in one of its scopes is not enough: it needs every one.
    [USER.MEMBER, [CATEGORY.MEMBERS, CATEGORY.VIP], false],
    [USER.VIP, [CATEGORY.MEMBERS, CATEGORY.VIP], true],
  ])("user %s reading scopes %j: %s", async (userId, ids, expected) => {
    const world = await createAccessWorld();

    const decision = await decideContentAccessForScopes(
      world.contextFor(userId),
      { action: "read", scopes: scopes(...ids) },
    );

    expect(decision.allowed).toBe(expected);
  });

  it("lets nobody into a scope of a family the app does not have", async () => {
    const world = await createAccessWorld();

    const decision = await decideContentAccessForScopes(
      world.contextFor(USER.VIP),
      { action: "read", scopes: [{ family: "gone.family", scopeId: "1" }] },
    );

    expect(decision.allowed).toBe(false);
  });

  it("keeps unfiled records, intersects assigned scopes and omits missing records", async () => {
    const { memory, contextFor } = await createAccessWorld();
    const definition = defineContentType({
      id: "test.scoped",
      tableName: "test_scoped",
      access: { from: "categories" },
      fields: {
        title: field.text({ required: true }),
        categories: field.relation({
          multiple: true,
          target: () => testAccessCategoryContentType,
        }),
      },
    });
    const model = createContentModel(definition, {
      references: { categories: () => accessCategories.table.id },
    });
    await memory.db
      .insert(model.table)
      .values([1, 2, 3].map(id => ({ id, title: String(id) })));
    await memory.db.insert(model.advancedTables.junctions.categories).values([
      { itemId: 2, relatedItemId: CATEGORY.MEMBERS, position: 0 },
      { itemId: 2, relatedItemId: CATEGORY.VIP, position: 1 },
      { itemId: 3, relatedItemId: 999, position: 0 },
    ]);
    const flags = await createContentAccess(contextFor(USER.MEMBER)).flags(
      model,
      [1, 2, 3, 4],
    );
    expect(flags.get("1")?.canRead).toBe(true);
    expect(flags.get("2")).toMatchObject({
      canView: true,
      canRead: false,
      canComment: false,
      canCreate: false,
      canDownloadAttachments: false,
    });
    expect(flags.get("3")?.canView).toBe(false);
    expect(flags.has("4")).toBe(false);
    const vip = await createContentAccess(contextFor(USER.VIP)).flags(
      model,
      [2],
    );
    expect(vip.get("2")?.canRead).toBe(true);
  });

  it("intersects repeated scopes without mixing families, rows or actors", async () => {
    const { contextFor } = await createAccessWorld();
    const c = contextFor(USER.MEMBER);
    // The members-only board and the VIP category have the same numeric id.
    const board = {
      family: testAccessBoards.id,
      scopeId: String(BOARD.MEMBERS),
    };
    const vip = scopes(CATEGORY.VIP);
    const groups = new Map([
      ["board", [board]],
      ["both", [board, ...vip]],
      ["category", vip],
      ["unknown", [board, { ...board, family: "missing" }]],
    ]);
    const member = await flagsForAccessGroups(c, groups);
    expect(member.get("both")?.canRead).toBe(false);
    expect(member.get("board")?.canRead).toBe(true);
    expect(member.get("category")?.canRead).toBe(false);
    expect(member.get("unknown")?.canView).toBe(false);

    const guest = await flagsForAccessGroups(c, groups, { kind: "guest" });
    expect(guest.get("board")?.canView).toBe(false);
    expect(guest.get("category")?.canView).toBe(true);
  });

  it("skips role queries when every record is unscoped", async () => {
    const { contextFor, memory } = await createAccessWorld();
    const select = vi.spyOn(memory.db, "select");
    const flags = await flagsForAccessGroups(
      contextFor(USER.MEMBER),
      new Map([
        [1, []],
        [2, []],
      ]),
    );
    expect(flags.get(1)?.canRead).toBe(true);
    expect(flags.get(2)?.canRead).toBe(true);
    expect(select).not.toHaveBeenCalled();
  });

  it("reports the first unmet requirement per action across different families", async () => {
    const { contextFor } = await createAccessWorld();
    const gone = { family: "gone", scopeId: "1" };
    const { denied } = await contentAccessFlagsForScopes(contextFor(), {
      scopes: [...scopes(CATEGORY.MEMBERS), gone],
    });
    expect(denied.view).toMatchObject(gone);
    for (const action of ["read", "comment", "downloadAttachments"] as const) {
      expect(denied[action]).toMatchObject({
        family: FAMILY,
        scopeId: String(CATEGORY.MEMBERS),
        action: "read",
      });
    }
  });

  it("holds a root role to the rules like any other role", async () => {
    const world = await createAccessWorld({
      rules: {
        [FAMILY]: {
          [CATEGORY.MEMBERS]: { read: { mode: "roles", roleIds: [] } },
        },
      },
    });

    const decision = await decideContentAccessForScopes(
      world.contextFor(USER.ROOT),
      { action: "read", scopes: scopes(CATEGORY.MEMBERS) },
    );

    expect(decision.allowed).toBe(false);
  });
});

describe("changes apply on the next request", () => {
  it("stops counting a secondary role the moment it is taken away", async () => {
    const world = await createAccessWorld();
    const canSeeVip = async () =>
      await createContentAccess(world.contextFor(USER.VIP)).canScope(
        testAccessBoards.id,
        BOARD.VIP,
        "view",
      );

    await expect(canSeeVip()).resolves.toBe(true);

    await world.memory.db
      .delete(core_users_secondary_roles)
      .where(
        and(
          eq(core_users_secondary_roles.userId, USER.VIP),
          eq(core_users_secondary_roles.roleId, ROLE.VIP),
        ),
      );

    await expect(canSeeVip()).resolves.toBe(false);
  });

  it("closes a container moved under a restricted parent", async () => {
    const world = await createAccessWorld();
    const canRead = async () =>
      await createContentAccess(world.contextFor(USER.MEMBER)).canRecord(
        accessTopics,
        TOPIC.OPEN_CHILD,
        "read",
      );

    await expect(canRead()).resolves.toBe(true);

    await world.memory.db
      .update(core_content_containers)
      .set({ parentId: BOARD.VIP })
      .where(eq(core_content_containers.id, BOARD.OPEN_CHILD));

    await expect(canRead()).resolves.toBe(false);
  });
});
