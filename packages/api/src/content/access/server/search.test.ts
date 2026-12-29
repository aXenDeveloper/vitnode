import { expect, it, vi } from "vitest";

import {
  BOARD,
  CATEGORY,
  createAccessWorld,
  ROLE,
  testAccessBoards,
  testAccessCategoryContentType,
  testAccessTopicContentType,
  TOPIC,
  USER,
} from "@/tests/content-access";

import {
  contentSearchAllowedScopes,
  verifyContentSearchHits,
  withContentSearchAccessScopes,
} from "./search";

it("keeps open scopes in a restricted search and honors all roles of a rule", async () => {
  const boards = testAccessBoards.id;
  const categories = testAccessCategoryContentType.id;
  const world = await createAccessWorld({
    rules: {
      [categories]: {
        [CATEGORY.VIP]: {
          read: { mode: "roles", roleIds: [ROLE.ROOT, ROLE.VIP] },
        },
      },
    },
  });
  const tokens = await contentSearchAllowedScopes(
    world.contextFor(USER.MEMBER),
  );
  expect(tokens).toContain(`${boards}:${BOARD.OPEN}`);
  expect(tokens).not.toContain(`${categories}:${CATEGORY.VIP}`);
  expect(
    await contentSearchAllowedScopes(world.contextFor(USER.VIP)),
  ).toBeNull();
});

it("keeps localized hits in order and rechecks access against live scopes", async () => {
  const world = await createAccessWorld();
  const c = world.contextFor(USER.MEMBER);
  const itemType = testAccessTopicContentType.id;
  const open = { itemType, itemId: TOPIC.OPEN };
  const vip = { itemType, itemId: TOPIC.VIP };
  const missing = { itemType, itemId: 999 };
  const docs = [open, vip, { ...open, locale: "pl" }, missing];
  const indexed = await withContentSearchAccessScopes(c, docs);
  expect(indexed[3]).toMatchObject({ accessScopes: [":missing:999"] });
  expect(indexed[2]).toEqual({ ...indexed[0], locale: "pl" });
  const hits = docs.map(doc => ({ ...doc, accessScopes: [] }));
  expect(await verifyContentSearchHits(c, hits)).toEqual({
    kept: [hits[0], hits[2]],
    dropped: [hits[1], hits[3]],
  });
});

it("skips the role lookup when no hit has access rules", async () => {
  const world = await createAccessWorld();
  const read = vi.spyOn(world.memory.db, "select");
  const hits = [{ itemType: "external", itemId: 1 }];
  expect(
    await verifyContentSearchHits(world.contextFor(USER.MEMBER), hits),
  ).toEqual({ kept: hits, dropped: [] });
  expect(read).not.toHaveBeenCalled();
});
