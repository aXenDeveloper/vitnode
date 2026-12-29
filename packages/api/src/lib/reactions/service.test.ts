import type { Context } from "hono";

import { expect, it, vi } from "vitest";

import { core_languages_words } from "@/database/languages";
import {
  core_reactions,
  core_reactions_counts,
  core_reactions_entries,
  core_reactions_roles,
} from "@/database/reactions";
import { core_roles } from "@/database/roles";
import { IN_PROCESS_REQUEST_SCOPE } from "@/lib/request-scope";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";

import { forgetReactionCatalog, getReactionCatalog } from "./catalog";
import { REACTION_WORDS } from "./const";
import { readReactionSummaries } from "./service";

const catalog = ["like", "love", "off"].map((code, index) => ({
  allRoles: false,
  code,
  enabled: code !== "off",
  fileId: null,
  icon: "icon:heart",
  id: index + 1,
  kind: "icon",
  points: 1,
  position: 3 - index,
  posterFileId: null,
}));

const context = (db: unknown, user: null | object, scope = {}) => {
  const values: Record<string, unknown> = {
    cache: createTestCache(),
    db,
    user,
  };
  return {
    env: { [IN_PROCESS_REQUEST_SCOPE]: scope },
    get: (name: string) => values[name],
    req: { method: "GET" },
  } as unknown as Context;
};

it("keeps counts in catalog order, advances hidden versions and isolates viewer entries in a mixed batch", async () => {
  const key = { pluginId: "forum", targetType: "topic", targetId: "a" };
  const { db } = createMemoryDb([
    [core_reactions, catalog],
    [core_roles, [{ id: 1, allowReact: true, allowReactOwnContent: false }]],
    [
      core_reactions_counts,
      [
        { ...key, reactionId: 1, count: 2, version: 3 },
        { ...key, reactionId: 2, count: 1, version: 1 },
        { ...key, reactionId: 3, count: 7, version: 9 },
        { ...key, targetId: "b", reactionId: 2, count: 0, version: 4 },
        { ...key, targetId: "private", reactionId: 1, count: 4, version: 5 },
        { ...key, pluginId: "other", reactionId: 1, count: 30, version: 42 },
      ],
    ],
    [
      core_reactions_entries,
      [
        { ...key, reactionId: 2, userId: 2 },
        { ...key, reactionId: 1, userId: 1 },
        { ...key, reactionId: 3, userId: 1 },
        { ...key, targetId: "private", reactionId: 1, userId: 1 },
      ],
    ],
  ]);
  const target = {
    pluginId: key.pluginId,
    definition: {
      type: key.targetType,
      parseId: (id: string) => id,
      access: async () =>
        Promise.resolve(
          new Map([
            ["a", { authorId: 2, canRead: true }],
            ["b", { authorId: 1, canRead: true }],
            ["private", { authorId: 2, canRead: false }],
          ]),
        ),
    },
  };
  const member = context(db, { id: 1, roleId: 1 });
  const a = {
    canReact: true,
    counts: [
      { code: "love", count: 1 },
      { code: "like", count: 2 },
    ],
    id: "a",
    seq: 9,
    total: 3,
    viewer: ["like"],
  };
  const empty = { canReact: false, counts: [], seq: 0, total: 0, viewer: [] };
  expect(
    await readReactionSummaries(member, target, [
      "b",
      "private",
      "a",
      "missing",
      "a",
    ]),
  ).toEqual([
    { ...empty, id: "b", seq: 4 },
    { ...empty, id: "private" },
    a,
    { ...empty, id: "missing" },
    a,
  ]);
  expect(await readReactionSummaries(context(db, null), target, ["a"])).toEqual(
    [{ ...a, viewer: [] }],
  );
});

it("groups roles and titles once per page render and refreshes the catalog on invalidation", async () => {
  const { db } = createMemoryDb([
    [core_reactions, catalog],
    [core_reactions_roles, [{ reactionId: 1, roleId: 2, dailyLimit: 5 }]],
    [
      core_languages_words,
      [
        {
          ...REACTION_WORDS,
          variable: "title",
          itemId: 2,
          languageCode: "en",
          value: "Love",
        },
      ],
    ],
  ]);
  const select = vi.spyOn(db, "select");
  const scope = {};
  const c = context(db, null, scope);
  expect(await getReactionCatalog(c)).toMatchObject([
    { code: "off", roles: [], title: [] },
    { code: "love", roles: [], title: [{ languageCode: "en", value: "Love" }] },
    { code: "like", roles: [{ dailyLimit: 5, roleId: 2 }], title: [] },
  ]);
  select.mockClear();
  await getReactionCatalog(context(db, null, scope));
  expect(select).not.toHaveBeenCalled();
  await forgetReactionCatalog(c);
  await getReactionCatalog(c);
  expect(select).toHaveBeenCalled();
  select.mockClear();
  await getReactionCatalog(context(db, null));
  expect(select).toHaveBeenCalled();
});
