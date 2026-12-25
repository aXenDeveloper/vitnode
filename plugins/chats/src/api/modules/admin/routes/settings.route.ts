import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/api/builders";
import { json, PRIVATE, REFUSALS } from "@/api/lib/errors";
import { loadChatsSettings } from "@/api/lib/settings";
import { saveChatsSettings } from "@/api/lib/settings-save";
import { zodAdminSettings } from "@/contract/admin";
import { staffPermissions } from "@/staff-permissions";

export const readSettingsAdminRoute = buildRoute({
  adminStaffPermission: staffPermissions.admin.settings.canView,
  route: {
    method: "get",
    path: "/settings",
    description: "The site's chats settings (Admin only)",
    responses: { ...REFUSALS, 200: json(zodAdminSettings, "Settings") },
  },
  handler: async c =>
    c.json(
      {
        ...(await loadChatsSettings(c.get("db"))),
        isPrivateStorageReady: c.get("storage").supportsPrivateFiles(),
      },
      200,
      PRIVATE,
    ),
});

export const saveSettingsAdminRoute = buildRoute({
  adminStaffPermission: staffPermissions.admin.settings.canEdit,
  route: {
    method: "put",
    path: "/settings",
    description:
      "Save the chats settings. A `revision` that is not the current one is a `conflict` (Admin only)",
    request: {
      body: {
        required: true,
        content: {
          "application/json": {
            schema: zodAdminSettings.omit({ isPrivateStorageReady: true }),
          },
        },
      },
    },
    responses: { ...REFUSALS, 200: json(zodAdminSettings, "Saved") },
  },
  handler: async c => {
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403);
    const saved = await saveChatsSettings(
      c,
      admin.user.id,
      c.req.valid("json"),
    );

    return c.json(
      {
        ...saved,
        isPrivateStorageReady: c.get("storage").supportsPrivateFiles(),
      },
      200,
      PRIVATE,
    );
  },
});
