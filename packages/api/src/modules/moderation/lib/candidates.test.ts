import type { Context } from "hono";

import { expect, it, vi } from "vitest";

import { core_moderators_permissions } from "@/database/moderators";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { MODERATION_PERMISSIONS } from "@/lib/moderation/const";
import { createMemoryDb } from "@/tests/memory-db";

import type { ReportRow } from "./reports";

import { eligibleReportAssignees } from "./candidates";

it("checks scoped assignees in two reads", async () => {
  const grant = (roleId: number, section: string) => ({
    permissions: [
      {
        module: "topics",
        permission: MODERATION_PERMISSIONS.manageReports,
        plugin: "forum",
        scope: { family: "section", ids: [section], mode: "selected" },
      },
    ],
    roleId,
    unrestricted: false,
    userId: null,
  });
  const users = [
    { id: 1, roleId: 10 },
    { id: 2, roleId: 20 },
    { id: 3, roleId: 30 },
    { id: 4, roleId: 10 },
    { id: 5, roleId: 50 },
  ];
  const { db } = createMemoryDb([
    [core_users, users],
    [core_roles, [{ id: 50, root: true }]],
    [core_users_secondary_roles, [{ roleId: 10, userId: 3 }]],
    [core_moderators_permissions, [grant(10, "a"), grant(20, "b")]],
  ]);
  const core = {
    moderation: {
      targets: [
        {
          definition: {
            permissionModule: "topics",
            scope: "section",
            type: "topic",
          },
          pluginId: "forum",
        },
      ],
    },
  };
  const values: Record<string, unknown> = { core, db };
  const c = { get: (key: string) => values[key] } as unknown as Context;
  const report = {
    pluginId: "forum",
    reporterId: 9,
    scopeId: "a",
    snapshot: {
      authors: [{ id: 4, name: "Author" }],
    } as ReportRow["snapshot"],
    targetType: "topic",
  };
  const select = vi.spyOn(db, "select");
  const candidates = [...users.toReversed(), { id: 8, roleId: 10 }];

  const ids = await eligibleReportAssignees(c, report, candidates);

  expect(ids).toEqual([5, 3, 1]);
  expect(select).toHaveBeenCalledTimes(2);
});
