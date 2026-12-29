import { describe, expect, it } from "vitest";

import { core_audit_logs } from "@/database/audit";
import { core_languages_words } from "@/database/languages";
import { core_roles } from "@/database/roles";
import { core_moderation_role_sanctions } from "@/database/warnings";
import { applySystemRoleSanction } from "@/lib/moderation/sanctions/write";
import {
  archive_members,
  createImportMembersWorld,
  failingInsert,
  ROLE,
} from "@/tests/import-members";

import type {
  ImportedRole,
  ImportedRoleSettings,
  RoleImportError,
} from "./import-role";

import { insertImportedRole } from "./import-role";

/** A role that may do nothing with a limit. */
const CLOSED: ImportedRoleSettings = {
  allowEditOwnContent: false,
  allowReact: false,
  allowUploadFiles: false,
};
const role = (
  value: string,
  settings: Record<string, unknown> = {},
): ImportedRole => ({
  name: [{ languageCode: "en", value }],
  settings: { ...CLOSED, ...settings },
});

const nameRows = (
  { rows }: ReturnType<typeof createImportMembersWorld>,
  roleId: number,
) =>
  rows(core_languages_words)
    .filter(({ itemId }) => itemId === roleId)
    .map(({ languageCode, value }) => [languageCode, value]);

describe("insertImportedRole", () => {
  it("stores the role, its names and one system entry, and tells nobody", async () => {
    const world = createImportMembersWorld();

    const { roleId } = await world.transaction(
      async tx =>
        await insertImportedRole(world.c, tx, {
          name: [
            { languageCode: "en", value: " Night readers " },
            { languageCode: "pl", value: "Nocni czytelnicy" },
          ],
          settings: { ...CLOSED, color: "#0a0", maxReactionsPerItem: 2 },
        }),
    );

    expect(
      world.rows(core_roles).find(({ id }) => id === roleId),
    ).toMatchObject({
      allowEditOwnContent: false,
      allowReact: false,
      allowUploadFiles: false,
      bypassWordFilter: false,
      color: "#0a0",
      default: false,
      guest: false,
      maxReactionsPerItem: 2,
      protected: false,
      requireMfa: false,
      root: false,
    });
    expect(nameRows(world, roleId)).toEqual([
      ["en", "Night readers"],
      ["pl", "Nocni czytelnicy"],
    ]);
    expect(world.rows(core_audit_logs)).toEqual([
      expect.objectContaining({
        action: "role.created",
        actorId: null,
        actorType: "system",
        area: "system",
        metadata: { imported: true },
        targetId: String(roleId),
        targetLabel: "Night readers",
      }),
    ]);
    expect(world.emitted).toEqual([]);
  });

  it("leaves nothing when the caller fails later", async () => {
    const world = createImportMembersWorld();
    const before = world.snapshot();

    await expect(
      world.transaction(async tx => {
        const { roleId } = await insertImportedRole(world.c, tx, role("New"));
        await applySystemRoleSanction(tx, {
          reason: "Imported",
          endsAt: null,
          requestKey: "group:1",
          roleId,
          type: "content_approval",
        });
        await insertImportedRole(world.c, tx, role("Newer"));
        throw new Error("the mapping failed");
      }),
    ).rejects.toThrow("the mapping failed");

    expect(world.snapshot()).toEqual(before);
    expect(world.rows(core_moderation_role_sanctions)).toEqual([]);
  });

  it.each<[string, unknown, Partial<RoleImportError>]>([
    [
      "a key that makes a role special",
      role("New", { root: true }),
      { code: "not_allowed", field: "settings.root" },
    ],
    [
      "such a key turned off",
      role("New", { guest: false }),
      { code: "not_allowed", field: "settings.guest" },
    ],
    [
      "a two-factor rule",
      role("New", { requireMfa: true }),
      { code: "not_allowed", field: "settings.requireMfa" },
    ],
    [
      "a word filter exception",
      role("New", { bypassWordFilter: false }),
      { code: "not_allowed", field: "settings.bypassWordFilter" },
    ],
    ["an id", { ...role("New"), id: 5 }, { code: "not_allowed", field: "id" }],
    [
      "a storage limit nobody stated",
      role("New", { allowUploadFiles: true, maxStorageForSubmit: null }),
      { code: "limit_required", field: "settings.totalMaxStorage" },
    ],
    [
      "one for a permission that is on by default",
      role("New", { allowReact: undefined }),
      { code: "limit_required", field: "settings.reactionsPerDay" },
    ],
    [
      "a limit of another system's -1",
      role("New", { totalMaxStorage: -1 }),
      { code: "invalid", field: "settings.totalMaxStorage" },
    ],
    [
      "a color by name",
      role("New", { color: "red" }),
      { code: "invalid", field: "settings.color" },
    ],
    ["an empty name", role("  "), { code: "invalid", field: "name.0.value" }],
    [
      "a name that turns the text around",
      role("New\u202e"),
      { code: "invalid", field: "name.0.value" },
    ],
    [
      "a language named twice",
      {
        ...role("New"),
        name: ["One", "Two"].map(value => ({ languageCode: "en", value })),
      },
      { code: "invalid", field: "name" },
    ],
    [
      "a language the app doesn't have",
      { ...role("New"), name: [{ languageCode: "xx", value: "New" }] },
      { code: "language_unknown", field: "name.0.languageCode" },
    ],
    [
      "one its config turns off",
      { ...role("New"), name: [{ languageCode: "de", value: "Neu" }] },
      { code: "language_disabled", field: "name.0.languageCode" },
    ],
    [
      "the name of a staff role in other letters",
      role("  site   STAFF "),
      { code: "name_taken", field: "name.0.value", roleIds: [ROLE.ADMIN] },
    ],
  ])("refuses %s, and lets the caller go on", async (_, input, refusal) => {
    const world = createImportMembersWorld();
    const roles = world.rows(core_roles).length;

    await world.transaction(async tx => {
      await expect(
        insertImportedRole(world.c, tx, input as ImportedRole),
      ).rejects.toMatchObject({ name: "RoleImportError", ...refusal });
      await insertImportedRole(world.c, tx, role("Next"));
    });

    expect(world.rows(core_roles)).toHaveLength(roles + 1);
    expect(world.rows(core_audit_logs)).toHaveLength(1);
  });

  it("refuses the database in place of a transaction", async () => {
    const world = createImportMembersWorld();
    const before = world.snapshot();

    await expect(
      insertImportedRole(world.c, world.memory.db as never, role("New")),
    ).rejects.toMatchObject({ code: "transaction_required" });
    expect(world.snapshot()).toEqual(before);
  });

  it("takes null as unlimited, and the same name in another language", async () => {
    const world = createImportMembersWorld();

    const { roleId } = await world.transaction(
      async tx =>
        await insertImportedRole(world.c, tx, {
          name: [{ languageCode: "pl", value: "Site Staff" }],
          settings: {
            editOwnContentMinutes: null,
            maxStorageForSubmit: 0,
            reactionsPerDay: null,
            totalMaxStorage: null,
          },
        }),
    );

    expect(
      world.rows(core_roles).find(({ id }) => id === roleId),
    ).toMatchObject({
      allowUploadFiles: true,
      editOwnContentMinutes: null,
      maxStorageForSubmit: 0,
      reactionsPerDay: null,
      totalMaxStorage: null,
    });
  });

  it("gives a name to one of two imports at once", async () => {
    const world = createImportMembersWorld();

    const results = await Promise.allSettled(
      ["Twins", "twins"].map(
        async name =>
          await world.transaction(
            async tx => await insertImportedRole(world.c, tx, role(name)),
          ),
      ),
    );

    expect(results[0].status).toBe("fulfilled");
    expect(results[1]).toMatchObject({ reason: { code: "name_taken" } });
  });

  it("rolls the role back when its names can't be stored", async () => {
    const world = createImportMembersWorld();
    const before = world.snapshot();
    const broken = new Error("connection lost");

    await expect(
      world.transaction(
        async tx =>
          await insertImportedRole(
            world.c,
            failingInsert(tx, core_languages_words, broken),
            role("New"),
          ),
      ),
    ).rejects.toBe(broken);

    expect(world.snapshot()).toEqual(before);
    expect(world.rows(archive_members)).toEqual([]);
  });
});
