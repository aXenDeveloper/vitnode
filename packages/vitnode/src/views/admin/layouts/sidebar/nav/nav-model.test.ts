import type { StaffPermissionSet } from "@vitnode/api/lib/permission-staff";

import { describe, expect, it } from "vitest";

import type { AdminNavConfig } from "./nav-model";

import {
  ADMIN_ANALYTICS_HREF,
  adminNavDeclarations,
  resolveAdminNav,
} from "./nav-model";

const topics = { id: "topics", permissionModule: "topics" };
const comments = { id: "comments", permissionModule: "comments" };
const forum = {
  analytics: {
    contentTypes: [topics, comments],
    reports: [
      { contentTypes: [topics], icon: null, id: "forum", path: "forum" },
    ],
  },
  pluginId: "@acme/forum",
};

const CORE = { module: "analytics", plugin: "@vitnode/core" };
const canView = { ...CORE, permission: "can_view" };

const analyticsReports = (
  permissions: Partial<StaffPermissionSet>,
  plugins: unknown[] = [forum],
) =>
  resolveAdminNav({
    declarations: adminNavDeclarations({ plugins } as AdminNavConfig),
    permissions: { permissions: [], root: false, ...permissions },
    t: Object.assign((key: string) => key, { has: () => true }),
  })
    .find(({ id }) => id === "core")
    ?.items.find(({ href }) => href === ADMIN_ANALYTICS_HREF)
    ?.items?.map(({ href }) => href.split("/").at(-1));

describe("the Advanced Analytics menu", () => {
  it("lists every report under Core for a root admin", () => {
    expect(analyticsReports({ root: true })).toEqual([
      "overview",
      "members",
      "retention",
      "content",
      "forum",
      "moderation",
    ]);
    expect(
      adminNavDeclarations({ plugins: [forum] }).map(({ id }) => id),
    ).toEqual(["core", "@acme/forum"]);
  });

  it("is gone without the view permission, whatever else is held", () => {
    expect(
      analyticsReports({
        permissions: [
          { ...CORE, permission: "can_view_moderation" },
          { module: "topics", permission: "can_view", plugin: "@acme/forum" },
        ],
      }),
    ).toBeUndefined();
  });

  it("keeps content, forum and moderation for admins who may read them", () => {
    expect(analyticsReports({ permissions: [canView] })).toEqual([
      "overview",
      "members",
      "retention",
    ]);
    expect(
      analyticsReports({
        permissions: [canView, { ...CORE, permission: "can_view_moderation" }],
      }),
    ).toContain("moderation");
  });

  it("shows content for any counted type, and forum only for topics", () => {
    const reports = analyticsReports({
      permissions: [
        canView,
        { module: "comments", permission: "can_view", plugin: "@acme/forum" },
      ],
    });

    expect(reports).toContain("content");
    expect(reports).not.toContain("forum");
  });

  it("has no content or forum report when no plugin counts anything", () => {
    expect(analyticsReports({ root: true }, [])).toEqual([
      "overview",
      "members",
      "retention",
      "moderation",
    ]);
  });
});
