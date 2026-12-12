import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { describe, expect, it } from "vitest";

import type { BulkMailKind } from "@/lib/bulk-mail/const";
import type { PermissionsStaffArgs } from "@/lib/permission-staff";

import { core_bulk_mails } from "@/database/bulk-mail";
import { core_roles } from "@/database/roles";
import { core_users_secondary_roles } from "@/database/users";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { staffPermissionArgs } from "@/lib/staff-permissions";
import { createTestCache } from "@/tests/cache";
import { createMemoryDb } from "@/tests/memory-db";
import { grantStaffPermissions } from "@/tests/staff-permissions";

import { sendBulkMailAdminRoute } from "./send.route";

const CALLER = { id: 1, roleId: 10 };
const { bulk_mail } = coreStaffPermissions.admin;
const CAN_SEND = [
  staffPermissionArgs(bulk_mail.canView),
  staffPermissionArgs(bulk_mail.canCreate),
  staffPermissionArgs(bulk_mail.canSend),
];

const appFor = async (
  kind: BulkMailKind,
  permissions: PermissionsStaffArgs[],
) => {
  const cache = createTestCache();
  await grantStaffPermissions(cache, { permissions, userId: CALLER.id });
  const memory = createMemoryDb([
    [core_roles, [{ default: false, guest: false, id: 10, root: false }]],
    [core_users_secondary_roles, []],
    [
      core_bulk_mails,
      [
        {
          audience: {},
          body: [],
          cursorUserId: 0,
          failedCount: 0,
          id: 7,
          kind,
          noticeReason:
            kind === "notice" ? "Our terms change on 1 March." : null,
          sentCount: 0,
          status: "draft",
          subject: [{ languageCode: "en", value: "Hello" }],
        },
      ],
    ],
  ]);
  const app = new OpenAPIHono();
  app.use("*", async (c, next) => {
    c.set("admin", { user: CALLER } as unknown as Context["var"]["admin"]);
    c.set("cache", cache);
    c.set("db", memory.db as unknown as Context["var"]["db"]);
    // No email adapter: a request that passes every permission check stops
    // at the adapter check, before anything is sent.
    c.set("core", {
      permissionStaff: [],
    } as unknown as Context["var"]["core"]);
    await next();
  });
  app.openapi(sendBulkMailAdminRoute.route, sendBulkMailAdminRoute.handler);

  return app;
};

const send = async (app: OpenAPIHono) =>
  await app.request("/7/send", {
    body: JSON.stringify({}),
    headers: { "Content-Type": "application/json" },
    method: "POST",
  });

describe("POST /admin/bulk-mail/{id}/send", () => {
  it("refuses a notice without can_send_notice", async () => {
    const response = await send(await appFor("notice", CAN_SEND));

    expect(response.status).toBe(403);
  });

  it.each([
    ["newsletter", CAN_SEND],
    ["notice", [...CAN_SEND, staffPermissionArgs(bulk_mail.canSendNotice)]],
  ] as const)("lets a %s through with its permission", async (kind, perms) => {
    const response = await send(await appFor(kind, [...perms]));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "email_not_configured" });
  });

  it("refuses an admin without can_send", async () => {
    const response = await send(
      await appFor("newsletter", [staffPermissionArgs(bulk_mail.canView)]),
    );

    expect(response.status).toBe(403);
  });
});
