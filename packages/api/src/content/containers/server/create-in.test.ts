import { describe, expect, it } from "vitest";

import type { ContentAccessScopeRules } from "@/content/access/policy";

import { defineContentType } from "@/content/define";
import { field } from "@/content/fields";
import { CONTENT_SYSTEM_ACTOR } from "@/content/server/actor";
import { createContentModel } from "@/content/server/model";
import { core_audit_logs } from "@/database/audit";
import {
  core_content_access_rule_roles,
  core_content_access_rules,
} from "@/database/content-access";
import { core_content_containers } from "@/database/content-containers";
import { insertImportedRole } from "@/models/role/import-role";
import {
  archive_members,
  createImportMembersWorld,
  type ImportTransaction,
  ROLE,
} from "@/tests/import-members";

import { defineContentContainer } from "../define";
import { createContentContainerService } from "./service";

const PLUGIN_ID = "@vitnode/example";

const boards = defineContentContainer({
  id: "test.imported-boards",
  access: true,
  fields: { color: field.color({ nullable: true }) },
  hierarchy: { maxDepth: 2 },
  localization: { defaultLocale: "en" },
  policies: { defaults: { publish: "immediate" } },
});
const topicType = defineContentType({
  id: "test.imported-topic",
  tableName: "test_imported_topics",
  publication: true,
  fields: {
    title: field.text({ required: true, maxLength: 100 }),
    slug: field.slug({ source: "title" }),
    author: field.user(),
    board: field.container({ definition: boards, required: true }),
  },
  publicApi: { path: "imported-topics", fields: ["id", "slug", "board"] },
  publicWrite: {
    ownership: { field: "author" },
    create: { fields: ["title", "board"], status: "published" },
  },
});
const open = defineContentContainer({ id: "test.imported-shelves" });

const LOCKED = 40;
const RULES: ContentAccessScopeRules = {
  comment: { mode: "roles", roleIds: [] },
  create: { mode: "roles", roleIds: [ROLE.WRITER] },
  downloadAttachments: { mode: "members" },
  read: { includeGuests: true, mode: "roles", roleIds: [ROLE.READER] },
  view: "inherit",
};
const APPROVE = { [topicType.id]: { publish: "approve" } } as const;

const createWorld = ({ privateStorage = true } = {}) => {
  const row = (id: number, parentId: null | number) => ({
    createdAt: new Date("2020-01-01T00:00:00.000Z"),
    definitionId: boards.id,
    id,
    metadata: {},
    name: `Board ${id}`,
    parentId,
    pluginId: PLUGIN_ID,
    policies: {},
    position: 0,
    slug: `board-${id}`,
    translations: {},
    updatedAt: new Date("2020-01-01T00:00:00.000Z"),
  });
  const world = createImportMembersWorld({
    core: {
      contentContainers: [boards, open].map(definition => ({
        definition,
        pluginId: PLUGIN_ID,
      })),
      contentModels: [
        { model: createContentModel(topicType), pluginId: PLUGIN_ID },
      ],
    },
    seed: [
      [core_content_containers, [row(LOCKED, null), row(LOCKED + 1, LOCKED)]],
      [core_content_access_rules, []],
      [core_content_access_rule_roles, []],
    ],
    storage: { supportsPrivateFiles: () => privateStorage },
  });
  const service = createContentContainerService(world.c, {
    definition: boards,
    pluginId: PLUGIN_ID,
  });

  return {
    ...world,
    createIn: async (
      tx: ImportTransaction,
      input: Record<string, unknown> = {},
      options: Record<string, unknown> = {},
    ) =>
      await service.createIn(
        tx,
        { name: "Archive", ...input },
        { access: RULES, actor: CONTENT_SYSTEM_ACTOR, ...options },
      ),
    /** Stored rules of a container, each with the roles it lists. */
    rulesOf: (id: number) =>
      world
        .rows(core_content_access_rules)
        .filter(({ scopeId }) => scopeId === String(id))
        .map(rule => [
          rule.action,
          rule.mode,
          world
            .rows(core_content_access_rule_roles)
            .filter(({ ruleId }) => ruleId === rule.id)
            .map(({ roleId }) => roleId),
        ])
        .sort(([a], [b]) => (String(a) < String(b) ? -1 : 1)),
  };
};

describe("createIn", () => {
  it("stores a board, its rules, its policy, and says what is left", async () => {
    const world = createWorld();

    const { board, maintenance, role } = await world.transaction(async tx => {
      const created = await insertImportedRole(world.c, tx, {
        name: [{ languageCode: "en", value: "Archivists" }],
        settings: {
          allowEditOwnContent: false,
          allowReact: false,
          allowUploadFiles: false,
        },
      });
      const { maintenance: left, record } = await world.createIn(
        tx,
        {
          parentId: LOCKED,
          slug: "archive",
          translations: { pl: { name: "Archiwum" } },
        },
        {
          access: {
            ...RULES,
            view: { mode: "roles", roleIds: [created.roleId] },
          },
          policies: { ...APPROVE },
        },
      );
      await tx
        .insert(archive_members)
        .values({ sourceId: "forum:4", targetId: record.id });

      return {
        board: record,
        maintenance: left,
        role: created.roleId,
      };
    });

    expect(
      world.rows(core_content_containers).find(({ id }) => id === board.id),
    ).toMatchObject({
      name: "Archive",
      parentId: LOCKED,
      policies: APPROVE,
      position: 1,
      slug: "archive",
      translations: { pl: { name: "Archiwum" } },
    });
    expect(world.rulesOf(board.id)).toEqual([
      ["comment", "roles", []],
      ["create", "roles", [ROLE.WRITER]],
      ["downloadAttachments", "members", []],
      ["read", expect.any(String), [ROLE.READER]],
      ["view", "roles", [role]],
    ]);
    const entries = world.rows(core_audit_logs).slice(1);
    expect(entries).toMatchObject([
      {
        action: "content.container_created",
        metadata: { parentId: LOCKED, policies: APPROVE },
        targetId: String(board.id),
        targetLabel: "Archive",
      },
      {
        action: "content.access_updated",
        changes: { access_view: { from: "inherit", to: "roles: Archivists" } },
        targetId: String(board.id),
      },
    ]);
    expect(new Set(entries.map(({ actorType }) => actorType))).toEqual(
      new Set(["system"]),
    );
    expect(world.emitted).toEqual([]);
    expect(maintenance).toEqual({
      contentTypeId: boards.id,
      itemId: String(board.id),
      pluginId: PLUGIN_ID,
      v: 1,
      work: ["access"],
    });
  });

  it("leaves nothing when the caller fails later", async () => {
    const world = createWorld();
    const before = world.snapshot();

    await expect(
      world.transaction(async tx => {
        await world.createIn(tx, { position: 0 });
        throw new Error("the mapping failed");
      }),
    ).rejects.toThrow("the mapping failed");

    expect(world.snapshot()).toEqual(before);
  });

  const without = ({ view: _, ...rules }: ContentAccessScopeRules) => rules;
  it.each<[string, object, object, object]>([
    ["a level too deep", { parentId: LOCKED + 1 }, {}, { code: "maxDepth" }],
    ["a missing parent", { parentId: 99 }, {}, { code: "parentNotFound" }],
    ["a taken slug", { slug: "board-40" }, {}, { code: "slugTaken" }],
    [
      "a language the app doesn't have",
      { translations: { xx: { name: "?" } } },
      {},
      { code: "invalidLocale" },
    ],
    [
      "a value of the wrong kind",
      { metadata: { color: "no color" } },
      {},
      { code: "invalidMetadata" },
    ],
    [
      "an action nobody answered",
      {},
      { access: without(RULES) },
      { action: "view", code: "invalidAccess" },
    ],
    [
      "an action that doesn't exist",
      {},
      { access: { ...RULES, moderate: "inherit" } },
      { code: "invalidAccess" },
    ],
    [
      "a rule that denies",
      {},
      {
        access: { ...RULES, read: { exceptRoleIds: [2], mode: "everyone" } },
      },
      { action: "read", code: "invalidAccess" },
    ],
    ["no rules", {}, { access: null }, { code: "invalidAccess" }],
    ["forgotten rules", {}, { access: undefined }, { code: "invalidAccess" }],
    [
      "an unknown role",
      {},
      { access: { ...RULES, view: { mode: "roles", roleIds: [2, 99] } } },
      { code: "unknownRole", roleIds: [99] },
    ],
    [
      "the guest role",
      {},
      { access: { ...RULES, view: { mode: "roles", roleIds: [ROLE.GUEST] } } },
      { code: "unknownRole", roleIds: [ROLE.GUEST] },
    ],
    [
      "a policy for content of another collection",
      {},
      { policies: { "test.other": { publish: "approve" } } },
      { code: "invalidPolicy" },
    ],
    [
      "an unknown policy",
      {},
      { policies: { [topicType.id]: { publish: "maybe" } } },
      { code: "invalidPolicy" },
    ],
  ])("refuses %s, and lets the caller go on", async (...given) => {
    const [, input, options, refusal] = given;
    const world = createWorld();
    const boardsBefore = world.rows(core_content_containers).length;

    const { record } = await world.transaction(async tx => {
      await expect(
        world.createIn(tx, { ...input }, { ...options }),
      ).rejects.toMatchObject(refusal);

      return await world.createIn(tx, { name: "Next" });
    });

    expect(world.rows(core_content_containers)).toHaveLength(boardsBefore + 1);
    // Its own rules only, and its own two entries.
    expect(world.rows(core_content_access_rules)).toHaveLength(4);
    expect(world.rulesOf(record.id)).toHaveLength(4);
    expect(world.rows(core_audit_logs)).toHaveLength(2);
  });

  it("doesn't restrict downloads that storage can't keep private", async () => {
    const world = createWorld({ privateStorage: false });
    const before = world.snapshot();

    await world.transaction(async tx => {
      await expect(world.createIn(tx)).rejects.toMatchObject({
        action: "downloadAttachments",
        code: "unsupportedStorage",
      });
    });

    expect(world.snapshot()).toEqual(before);
  });

  it("takes no rules for a collection without them", async () => {
    const world = createWorld();
    const shelves = createContentContainerService(world.c, {
      definition: open,
      pluginId: PLUGIN_ID,
    });
    const actor = CONTENT_SYSTEM_ACTOR;

    await world.transaction(async tx => {
      await expect(
        shelves.createIn(tx, { name: "Shelf" }, { access: RULES, actor }),
      ).rejects.toMatchObject({ code: "invalidAccess" });
      await expect(
        shelves.createIn(tx, { name: "Shelf" }, { access: null, actor }),
      ).resolves.toMatchObject({ record: { slug: "shelf" } });
    });
    expect(world.rows(core_content_access_rules)).toEqual([]);
  });
});
