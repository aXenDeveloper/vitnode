import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";
import { describe, expect, it } from "vitest";

import type {
  PermissionsStaffArgs,
  ResolvedStaffPermissionSet,
} from "../permission-staff";
import type {
  AnnouncementPlacementResource,
  RegisteredAnnouncementPlacement,
} from "./placements";

import { createTestCache } from "../../tests/cache";
import {
  grantStaffPermissions,
  ROOT_STAFF_PERMISSIONS,
} from "../../tests/staff-permissions";
import {
  announcementTargetResources,
  checkAnnouncementPlacement,
  requireAnnouncementActor,
} from "./access";
import { defineAnnouncementPlacement } from "./placements";

const FAMILY = "forum.forums";
const PLUGIN = "@vitnode/forum";
const MODULE = "forum_forums";

// Community (1) › Announcements (2); Brewing (4) › Espresso (5), Pour-over (6).
const RESOURCES: AnnouncementPlacementResource[] = [
  { chain: ["1"], context: [], hasChildren: true, id: "1", label: "Community" },
  {
    chain: ["2", "1"],
    context: ["Community"],
    hasChildren: false,
    id: "2",
    label: "Announcements",
  },
  { chain: ["4"], context: [], hasChildren: true, id: "4", label: "Brewing" },
  {
    chain: ["5", "4"],
    context: ["Brewing"],
    hasChildren: false,
    id: "5",
    label: "Espresso",
  },
  {
    chain: ["6", "4"],
    context: ["Brewing"],
    hasChildren: false,
    id: "6",
    label: "Pour-over",
  },
];

const forumPlacement: RegisteredAnnouncementPlacement = {
  definition: defineAnnouncementPlacement({
    find: async (_, ids) =>
      await Promise.resolve(RESOURCES.filter(item => ids.includes(item.id))),
    hierarchical: true,
    id: FAMILY,
    label: "forums",
    list: async () => await Promise.resolve(RESOURCES),
    permissionModule: MODULE,
    resolveViewer: async (_, id) =>
      await Promise.resolve(
        RESOURCES.find(item => item.id === id)?.chain ?? null,
      ),
  }),
  pluginId: PLUGIN,
};

const contextWith = (
  placements: RegisteredAnnouncementPlacement[] = [forumPlacement],
  extra: Record<string, unknown> = {},
): Context => {
  const values: Record<string, unknown> = {
    core: { announcements: { placements }, permissionStaff: [] },
    ...extra,
  };

  return {
    get: (key: string) => values[key],
    set: (key: string, value: unknown) => {
      values[key] = value;
    },
  } as unknown as Context;
};

const scoped = (permission: string, ids: string[]): PermissionsStaffArgs => ({
  module: MODULE,
  permission,
  plugin: PLUGIN,
  scope: { family: FAMILY, ids, mode: "selected" },
});

const site = (permission: string): PermissionsStaffArgs => ({
  module: "announcements",
  permission,
  plugin: "@vitnode/core",
});

const moderator = (
  permissions: PermissionsStaffArgs[],
): ResolvedStaffPermissionSet => ({ permissions, root: false, staff: true });

const forum = (resourceId: string, includeDescendants = false) => ({
  family: FAMILY,
  includeDescendants,
  resourceId,
});

// Manages Espresso alone, and publishes there; nothing else.
const ESPRESSO_MOD = moderator([
  scoped("can_view_announcements", ["5"]),
  scoped("can_manage_announcements", ["5"]),
  scoped("can_publish_announcements", ["5"]),
]);
// Manages the whole Brewing subtree, but publishes nowhere.
const BREWING_EDITOR = moderator([
  scoped("can_view_announcements", ["4:tree"]),
  scoped("can_manage_announcements", ["4:tree"]),
]);

describe("announcementTargetResources", () => {
  it("covers a target with its bare id or any subtree above it", () => {
    expect(announcementTargetResources(["5", "4"], false)).toEqual([
      "5",
      "5:tree",
      "4:tree",
    ]);
  });

  it("covers a target with descendants only by subtree grants", () => {
    expect(announcementTargetResources(["5", "4"], true)).toEqual([
      "5:tree",
      "4:tree",
    ]);
  });
});

describe("checkAnnouncementPlacement", () => {
  const check = async (
    set: ResolvedStaffPermissionSet,
    action: "archive" | "manage" | "publish",
    targets: ReturnType<typeof forum>[],
    placements?: RegisteredAnnouncementPlacement[],
  ) =>
    await checkAnnouncementPlacement(contextWith(placements), set, {
      action,
      placement: targets.length === 0 ? "site" : "scoped",
      targets,
    });

  it("lets a scoped moderator manage and publish in their forum", async () => {
    expect((await check(ESPRESSO_MOD, "manage", [forum("5")])).allowed).toBe(
      true,
    );
    expect((await check(ESPRESSO_MOD, "publish", [forum("5")])).allowed).toBe(
      true,
    );
  });

  it.each([
    ["a different forum", [forum("6")], ["6"]],
    ["a mixed selection", [forum("5"), forum("6")], ["6"]],
    ["its parent", [forum("4")], ["4"]],
    [
      "itself with descendants, without a subtree grant",
      [forum("5", true)],
      ["5"],
    ],
  ])("refuses %s and names what is denied", async (_, targets, denied) => {
    const result = await check(ESPRESSO_MOD, "manage", targets);
    expect(result.allowed).toBe(false);
    expect(result.denied.map(item => item.resourceId)).toEqual(denied);
  });

  it("refuses a site-wide notice without the site permission", async () => {
    expect((await check(ESPRESSO_MOD, "manage", [])).allowed).toBe(false);
    expect(
      (
        await check(
          moderator([site("can_view"), site("can_manage")]),
          "manage",
          [],
        )
      ).allowed,
    ).toBe(true);
  });

  it("never treats an empty scoped selection as the whole site", async () => {
    const result = await checkAnnouncementPlacement(
      contextWith(),
      { ...ROOT_STAFF_PERMISSIONS },
      { action: "manage", placement: "scoped", targets: [] },
    );
    expect(result.allowed).toBe(false);
  });

  it("lets a subtree grant cover the forum and its descendants", async () => {
    for (const targets of [
      [forum("4", true)],
      [forum("5")],
      [forum("6", true)],
    ]) {
      expect((await check(BREWING_EDITOR, "manage", targets)).allowed).toBe(
        true,
      );
    }
    expect((await check(BREWING_EDITOR, "manage", [forum("2")])).allowed).toBe(
      false,
    );
  });

  it("keeps an editor without publish rights from publishing", async () => {
    const result = await check(BREWING_EDITOR, "publish", [forum("5")]);
    expect(result.allowed).toBe(false);
    expect(result.denied.map(item => item.resourceId)).toEqual(["5"]);
  });

  it.each([
    ["a deleted forum", [forum("99")], [forumPlacement]],
    ["an absent Forum plugin", [forum("5")], []],
  ])("reports %s as unknown, even for root", async (_, targets, placements) => {
    const result = await check(
      { ...ROOT_STAFF_PERMISSIONS },
      "manage",
      targets,
      placements,
    );
    expect(result.allowed).toBe(false);
    expect(result.unknown).toHaveLength(1);
  });
});

describe("requireAnnouncementActor", () => {
  const actorOf = async (context: Context) => {
    try {
      return await requireAnnouncementActor(context);
    } catch (error) {
      return error instanceof HTTPException ? error.status : error;
    }
  };

  it("refuses an AdminCP session without a member session", async () => {
    const context = contextWith([forumPlacement], {
      admin: { user: { id: 1, roleId: 1 } },
      cache: createTestCache(),
    });
    expect(await actorOf(context)).toBe(401);
  });

  it("refuses staff with no announcement grant, admits a scoped one", async () => {
    const cache = createTestCache();
    await grantStaffPermissions(cache, {
      permissions: [
        { module: "warnings", permission: "can_warn", plugin: "@vitnode/core" },
      ],
      type: "moderator",
      userId: 2,
    });
    await grantStaffPermissions(cache, {
      permissions: ESPRESSO_MOD.permissions,
      type: "moderator",
      userId: 3,
    });
    const as = (id: number) =>
      contextWith([forumPlacement], { cache, user: { id, roleId: 10 } });

    expect(await actorOf(as(2))).toBe(403);
    expect(await actorOf(as(3))).toMatchObject({ user: { id: 3 } });
  });
});
