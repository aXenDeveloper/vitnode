import type { StaffPermissionSet } from "@vitnode/api/lib/permission-staff";

import { EMPTY_STAFF_PERMISSION_SET } from "@vitnode/api/lib/staff-permission";
import { defineStaffPermissions } from "@vitnode/api/lib/staff-permissions";
import { describe, expect, it } from "vitest";

import type {
  AdminNavConfig,
  AdminNavTranslator,
} from "../sidebar/nav/nav-model";

import { buildAdminNav } from "../sidebar/nav/nav-model";
import { flattenAdminNav } from "./flatten-nav";
import { adminSearchOnlyItems } from "./search-only-pages";

const CORE = "@vitnode/core";

const t: AdminNavTranslator = Object.assign((key: string): string => key, {
  has: () => false,
});

const config = (plugins: AdminNavConfig["plugins"] = []): AdminNavConfig => ({
  plugins,
});

const root: StaffPermissionSet = { root: true, permissions: [] };

const only = (
  ...permissions: { module: string; permission: string; plugin?: string }[]
): StaffPermissionSet => ({
  root: false,
  permissions: permissions.map(({ module, permission, plugin }) => ({
    module,
    permission,
    plugin: plugin ?? CORE,
  })),
});

/** The whole pipeline: config + permissions -> the palette's page index. */
const searchIndex = (
  permissions: StaffPermissionSet,
  plugins: AdminNavConfig["plugins"] = [],
) => [
  ...flattenAdminNav(
    buildAdminNav({
      permissions,
      t,
      vitNodeConfig: config(plugins) as never,
    }),
  ),
  ...adminSearchOnlyItems({ permissions, t }),
];

const hrefs = (items: { href: string }[]) => items.map(item => item.href);

describe("the palette indexes only what the sidebar shows", () => {
  it("gives a root admin every screen, including the search-only ones", () => {
    const index = searchIndex(root);

    expect(hrefs(index)).toContain("/admin/core/users/roles");
    // Never in the sidebar; reachable from the user menu and the palette.
    expect(hrefs(index)).toContain("/admin/core/debug");
  });

  it("does not index a screen the admin cannot open", () => {
    const index = hrefs(
      searchIndex(only({ module: "roles", permission: "can_view" })),
    );

    expect(index).toContain("/admin/core/users/roles");
    expect(index).not.toContain("/admin/core/staff/admins");
    expect(index).not.toContain("/admin/core/system/files");
  });

  /**
   * A search-only page carries its own permission tuple rather than inheriting
   * one, because it is not in the navigation to inherit from.
   */
  it("gates a search-only page on its own permission", () => {
    expect(
      hrefs(searchIndex(only({ module: "roles", permission: "can_view" }))),
    ).not.toContain("/admin/core/debug");

    expect(
      hrefs(searchIndex(only({ module: "debug", permission: "can_view" }))),
    ).toContain("/admin/core/debug");
  });

  it.each([
    ["ai", "ai"],
    ["system", "cache"],
    ["cron", "cron"],
    ["users", "deletions"],
    ["plugins", "plugins"],
    ["queue", "queue"],
    ["system", "search"],
    ["system", "services"],
    ["plugins", "vitnode"],
  ])("requires the debug layout and %s grant for %s", (module, tab) => {
    const parent = { module: "debug", permission: "can_view" };
    const child = { module, permission: "can_view" };
    const href = `/admin/core/debug/${tab}`;

    expect(hrefs(searchIndex(only(child)))).not.toContain(href);
    expect(hrefs(searchIndex(only(parent)))).not.toContain(href);
    expect(hrefs(searchIndex(only(parent, child)))).toContain(href);
  });

  it("does not index a plugin's screens, or name the plugin, without permission", () => {
    const plugins = [
      {
        pluginId: "@vitnode/example",
        admin: {
          nav: [
            {
              href: "/admin/example/reports",
              id: "reports",
              permission: defineStaffPermissions(
                { id: "@vitnode/example" },
                { admin: { reports: ["can_view"] } },
              ).admin.reports.canView,
            },
          ],
        },
      },
    ] as unknown as AdminNavConfig["plugins"];

    const hidden = searchIndex(EMPTY_STAFF_PERMISSION_SET, plugins);

    expect(hrefs(hidden)).not.toContain("/admin/example/reports");
    // The group heading is a search field too - it must not leak either.
    expect(hidden.map(item => item.groupTitle)).not.toContain(
      "@vitnode/example.title",
    );

    const visible = searchIndex(
      only({
        module: "reports",
        permission: "can_view",
        plugin: "@vitnode/example",
      }),
      plugins,
    );

    expect(hrefs(visible)).toContain("/admin/example/reports");
  });
});

describe("flattening", () => {
  it("preserves an external entry's new-tab classification", () => {
    const plugins = [
      {
        pluginId: "@vitnode/example",
        admin: {
          nav: [
            {
              href: "https://status.example.com",
              id: "status",
              isOpenInNewTab: true,
            },
            { href: "/admin/example/inline", id: "inline" },
          ],
        },
      },
    ] as unknown as AdminNavConfig["plugins"];

    const index = flattenAdminNav(
      buildAdminNav({
        permissions: root,
        t,
        vitNodeConfig: config(plugins) as never,
      }),
    );

    expect(
      index.find(item => item.href === "https://status.example.com"),
    ).toMatchObject({ isOpenInNewTab: true });
    expect(
      index.find(item => item.href === "/admin/example/inline")?.isOpenInNewTab,
    ).toBeUndefined();
  });
});
