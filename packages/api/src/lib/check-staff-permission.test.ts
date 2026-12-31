import type { Context } from "hono";

import { describe, expect, it, vi } from "vitest";

import { core_admin_permissions } from "@/database/admins";
import { core_moderators_permissions } from "@/database/moderators";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import type {
  PermissionsStaffArgs,
  PermissionStaffCatalogEntry,
} from "./permission-staff";

import {
  getStaffFlags,
  isStaff,
  loadStaffPermissionsOfUsers,
  resolveStaffPermissions,
} from "./check-staff-permission";
import { normalizePermissionStaffModules } from "./permission-staff";
import { invalidateAllStaffPermissions } from "./staff-permission-cache";

const ROOT_ROLE = 1;
const MEMBER_ROLE = 3;
const STAFF_ROLE = 4;

const USER = { id: 7, roleId: MEMBER_ROLE };

const DELETE_POSTS = {
  module: "posts",
  permission: "can_delete",
  plugin: "@vitnode/core",
};

const staffEntry = (entry: {
  permissions?: PermissionsStaffArgs[];
  roleId?: number;
  unrestricted?: boolean;
  userId?: number;
}) => ({
  permissions: [],
  roleId: null,
  unrestricted: false,
  userId: null,
  ...entry,
});

const contextWith = ({
  admin = [],
  cache = createTestCache(),
  catalog,
  moderator = [],
  users = [USER],
  secondaryRoleIds = [],
}: {
  admin?: ReturnType<typeof staffEntry>[];
  cache?: ReturnType<typeof createTestCache>;
  catalog?: PermissionStaffCatalogEntry[];
  moderator?: ReturnType<typeof staffEntry>[];
  secondaryRoleIds?: number[];
  users?: (typeof USER)[];
}) => {
  const { db } = createMemoryDb([
    [core_users, users],
    [
      core_users_secondary_roles,
      secondaryRoleIds.map(roleId => ({ roleId, userId: USER.id })),
    ],
    [
      core_roles,
      [
        { id: ROOT_ROLE, root: true },
        { id: MEMBER_ROLE, root: false },
        { id: STAFF_ROLE, root: false },
      ],
    ],
    [core_admin_permissions, admin],
    [core_moderators_permissions, moderator],
  ]);
  const values: Record<string, unknown> = {
    cache,
    core: catalog ? { permissionStaff: catalog } : undefined,
    db,
  };

  return Object.assign(
    { get: (key: string) => values[key] } as unknown as Context,
    { db },
  );
};

it("matches direct and shared grants without leaking access across the batch", async () => {
  const c = contextWith({
    admin: [
      staffEntry({ permissions: [DELETE_POSTS], userId: 8 }),
      staffEntry({ roleId: STAFF_ROLE }),
      staffEntry({ userId: 9, unrestricted: true }),
    ],
    secondaryRoleIds: [STAFF_ROLE, ROOT_ROLE],
    users: [
      USER,
      { id: 8, roleId: STAFF_ROLE },
      { id: 9, roleId: MEMBER_ROLE },
      { id: 10, roleId: MEMBER_ROLE },
    ],
  });
  const select = vi.spyOn(c.db, "select");
  const sets = await loadStaffPermissionsOfUsers(c, {
    type: "admin",
    userIds: [USER.id, 8, 8, 9, 10, 404],
  });

  expect(select).toHaveBeenCalledTimes(2);
  expect(sets.size).toBe(4);
  expect(sets.get(USER.id)?.root).toBe(true);
  expect(sets.get(8)).toEqual({
    permissions: [DELETE_POSTS],
    root: false,
    staff: true,
  });
  expect(sets.get(9)?.root).toBe(true);
  expect(sets.get(10)).toEqual({ permissions: [], root: false, staff: false });
});

describe("isStaff", () => {
  it("is false for a member with no staff entry", async () => {
    const c = contextWith({});

    expect(await isStaff(c, { type: "admin", userId: USER.id })).toBe(false);
    expect(await isStaff(c, { type: "moderator", userId: USER.id })).toBe(
      false,
    );
  });

  it("counts an entry with zero permissions as staff", async () => {
    const c = contextWith({ admin: [staffEntry({ userId: USER.id })] });

    expect(await isStaff(c, { type: "admin", userId: USER.id })).toBe(true);
    expect(
      await resolveStaffPermissions(c, { type: "admin", user: USER }),
    ).toEqual({ permissions: [], root: false, staff: true });
  });

  it("keeps the two staff types apart", async () => {
    const c = contextWith({
      moderator: [staffEntry({ permissions: [DELETE_POSTS], userId: USER.id })],
    });

    expect(await isStaff(c, { type: "moderator", userId: USER.id })).toBe(true);
    expect(await isStaff(c, { type: "admin", userId: USER.id })).toBe(false);
  });

  it("finds a staff entry held through a secondary role", async () => {
    const c = contextWith({
      admin: [staffEntry({ roleId: STAFF_ROLE })],
      secondaryRoleIds: [STAFF_ROLE],
    });

    expect(await isStaff(c, { type: "admin", userId: USER.id })).toBe(true);
  });

  it("makes a secondary root role staff of both types", async () => {
    const c = contextWith({ secondaryRoleIds: [ROOT_ROLE] });

    expect(await isStaff(c, { type: "admin", userId: USER.id })).toBe(true);
    expect(await isStaff(c, { type: "moderator", userId: USER.id })).toBe(true);
  });

  it("is false for a user that does not exist", async () => {
    expect(await isStaff(contextWith({}), { type: "admin", userId: 404 })).toBe(
      false,
    );
  });

  it("answers from the cache unless asked to look live", async () => {
    const cache = createTestCache();
    await grantStaffPermissions(cache, { permissions: [], userId: USER.id });
    const c = contextWith({ cache });

    expect(await isStaff(c, { type: "admin", userId: USER.id })).toBe(true);
    expect(
      await isStaff(c, { live: true, type: "admin", userId: USER.id }),
    ).toBe(false);
  });
});

describe("getStaffFlags", () => {
  it("agrees with isStaff", async () => {
    const c = contextWith({
      moderator: [staffEntry({ roleId: STAFF_ROLE })],
      secondaryRoleIds: [STAFF_ROLE],
    });

    const flags = await getStaffFlags(c, USER);
    expect(flags).toEqual({ isAdmin: false, isModerator: true });
    expect(flags).toEqual({
      isAdmin: await isStaff(c, { live: true, type: "admin", userId: USER.id }),
      isModerator: await isStaff(c, {
        live: true,
        type: "moderator",
        userId: USER.id,
      }),
    });
  });

  it("answers a warm user from the cache without touching the database", async () => {
    const cache = createTestCache();
    await grantStaffPermissions(cache, { permissions: [], userId: USER.id });
    await grantStaffPermissions(cache, {
      permissions: [],
      type: "moderator",
      userId: USER.id,
    });
    const c = contextWith({ cache });
    const select = vi.spyOn(c.db, "select");

    expect(await getStaffFlags(c, USER)).toEqual({
      isAdmin: true,
      isModerator: true,
    });
    expect(select).not.toHaveBeenCalled();
  });

  it("loads only the type the cache is missing", async () => {
    const cache = createTestCache();
    await grantStaffPermissions(cache, { permissions: [], userId: USER.id });
    const c = contextWith({
      cache,
      moderator: [staffEntry({ userId: USER.id })],
    });

    expect(await getStaffFlags(c, USER)).toEqual({
      isAdmin: true,
      isModerator: true,
    });
  });

  it("caches what it loaded for the next request", async () => {
    const cache = createTestCache();
    const c = contextWith({ admin: [staffEntry({ userId: USER.id })], cache });
    await getStaffFlags(c, USER);
    const select = vi.spyOn(c.db, "select");

    expect(await getStaffFlags(c, USER)).toEqual({
      isAdmin: true,
      isModerator: false,
    });
    expect(select).not.toHaveBeenCalled();
  });

  it("reflects a revoked user entry once it is invalidated", async () => {
    const cache = createTestCache();
    const c = contextWith({
      cache,
      moderator: [staffEntry({ userId: USER.id })],
    });
    expect((await getStaffFlags(c, USER)).isModerator).toBe(true);

    await c.db.delete(core_moderators_permissions);
    await invalidateAllStaffPermissions(c);

    expect((await getStaffFlags(c, USER)).isModerator).toBe(false);
  });

  it("reflects a revoked role entry once every user is invalidated", async () => {
    const cache = createTestCache();
    const c = contextWith({
      admin: [staffEntry({ roleId: STAFF_ROLE })],
      cache,
      secondaryRoleIds: [STAFF_ROLE],
    });
    expect((await getStaffFlags(c, USER)).isAdmin).toBe(true);

    await c.db.delete(core_admin_permissions);
    await invalidateAllStaffPermissions(c);

    expect((await getStaffFlags(c, USER)).isAdmin).toBe(false);
  });

  it("does not file a load under an epoch that moved while it ran", async () => {
    const cache = createTestCache();
    const c = contextWith({ admin: [staffEntry({ userId: USER.id })], cache });
    const readSystem = cache.getSystem.bind(cache);
    vi.spyOn(cache, "getSystem").mockImplementationOnce(async key => {
      const epoch = await readSystem(key);
      await invalidateAllStaffPermissions(c);

      return epoch;
    });

    await getStaffFlags(c, USER);
    await c.db.delete(core_admin_permissions);

    expect((await getStaffFlags(c, USER)).isAdmin).toBe(false);
  });
});

describe("resolveStaffPermissions with scoped grants", () => {
  const FAMILY = "forum.section";
  const reports = (
    permission: string,
    ids: string[],
  ): PermissionsStaffArgs => ({
    module: "topics",
    permission,
    plugin: "@vitnode/forum",
    scope: { family: FAMILY, ids, mode: "selected" },
  });
  const CATALOG: PermissionStaffCatalogEntry[] = [
    {
      admin: {},
      moderator: normalizePermissionStaffModules({
        topics: [
          { permission: "can_view_reports", scope: FAMILY },
          {
            dependsOn: ["can_view_reports"],
            permission: "can_manage_reports",
            scope: FAMILY,
          },
        ],
      }),
      pluginId: "@vitnode/forum",
    },
  ];

  it("keeps the distinct scopes a user entry and a role entry grant", async () => {
    const c = contextWith({
      moderator: [
        staffEntry({
          permissions: [reports("can_view_reports", ["a"])],
          userId: USER.id,
        }),
        staffEntry({
          permissions: [reports("can_view_reports", ["b"])],
          roleId: STAFF_ROLE,
        }),
      ],
      secondaryRoleIds: [STAFF_ROLE],
    });

    expect(
      await resolveStaffPermissions(c, { type: "moderator", user: USER }),
    ).toEqual({
      permissions: [reports("can_view_reports", ["a", "b"])],
      root: false,
      staff: true,
    });
  });

  it("narrows a grant to where its dependency is held, across entries", async () => {
    const c = contextWith({
      catalog: CATALOG,
      moderator: [
        staffEntry({
          permissions: [reports("can_view_reports", ["a"])],
          userId: USER.id,
        }),
        staffEntry({
          permissions: [reports("can_manage_reports", ["a", "b"])],
          roleId: STAFF_ROLE,
        }),
      ],
      secondaryRoleIds: [STAFF_ROLE],
    });

    const { permissions } = await resolveStaffPermissions(c, {
      type: "moderator",
      user: USER,
    });

    expect(permissions).toEqual([
      reports("can_view_reports", ["a"]),
      reports("can_manage_reports", ["a"]),
    ]);
  });

  it("reflects a changed scope once the entry is invalidated", async () => {
    const c = contextWith({
      moderator: [
        staffEntry({
          permissions: [reports("can_view_reports", ["a"])],
          userId: USER.id,
        }),
      ],
    });
    const resolve = async () =>
      (await resolveStaffPermissions(c, { type: "moderator", user: USER }))
        .permissions;
    expect(await resolve()).toEqual([reports("can_view_reports", ["a"])]);

    await c.db
      .update(core_moderators_permissions)
      .set({ permissions: [reports("can_view_reports", ["b"])] });
    expect(await resolve()).toEqual([reports("can_view_reports", ["a"])]);

    await invalidateAllStaffPermissions(c);
    expect(await resolve()).toEqual([reports("can_view_reports", ["b"])]);
  });
});

it("shares an uncached staff read across the comments of one permissions request", async () => {
  const single = contextWith({});
  const batch = contextWith({});
  const one = vi.spyOn(single.db, "select");
  const many = vi.spyOn(batch.db, "select");
  const check = async (c: Context) =>
    resolveStaffPermissions(c, { type: "admin", user: USER });
  const expected = await check(single);
  const results = await Promise.all(
    Array.from({ length: 40 }, async () => check(batch)),
  );
  expect(results).toEqual(Array.from({ length: 40 }, () => expected));
  expect(one.mock.calls.length).toBeGreaterThan(0);
  expect(many.mock.calls.length).toBe(one.mock.calls.length);
});
