import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { resolveStaffPermissions } from "@/lib/check-staff-permission";
import { manifest } from "@/manifest";

export const sessionAdminRoute = buildRoute({
  adminAccess: {
    kind: "session",
    reason:
      "Read the signed-in administrator's own AdminCP identity and permissions",
  },
  route: {
    method: "get",
    description: "Verify admin session",
    path: "/session",
    request: {
      query: z.object({
        passive: z.literal("true").optional(),
      }),
    },
    responses: {
      200: {
        content: {
          "application/json": {
            schema: z.object({
              user: z.object({
                id: z.number(),
                email: z.string(),
                name: z.string(),
                nameCode: z.string(),
                createdAt: z.date(),
                newsletter: z.boolean(),
                avatarColor: z.string(),
                avatarUrl: z.string().nullable(),
                coverUrl: z.string().nullable(),
                emailVerified: z.boolean(),
                roleId: z.number(),
                birthday: z.date().nullable(),
              }),
              permissions: z.object({
                root: z.boolean(),
                permissions: z.array(
                  z.object({
                    plugin: z.string(),
                    module: z.string(),
                    permission: z.string(),
                  }),
                ),
              }),
              vitnode_version: z.string(),
              // When the session ends: the earliest of the idle timeout and
              // the absolute lifetime. Activity moves only the first.
              expiresAt: z.date(),
              // The absolute end, which no activity moves.
              absoluteExpiresAt: z.date(),
              // Until when a sensitive change needs no confirmation of
              // identity; `null` when one is needed now.
              recentAuthUntil: z.date().nullable(),
              signOutWhenTabsClose: z.boolean(),
            }),
          },
        },
        description: "User",
      },
      403: {
        description: "Access Denied",
      },
    },
  },
  handler: async c => {
    const user = c.get("admin")?.user;
    const session = c.get("adminSession");
    if (!(user && session)) throw new HTTPException(403);

    const permissions = await resolveStaffPermissions(c, {
      type: "admin",
      user,
    });

    return c.json({
      user,
      permissions,
      vitnode_version: manifest.version,
      expiresAt: session.expiresAt,
      absoluteExpiresAt: session.absoluteExpiresAt,
      recentAuthUntil:
        session.freshUntil && session.freshUntil.getTime() > Date.now()
          ? session.freshUntil
          : null,
      signOutWhenTabsClose:
        c.get("core").authorization.cookieDomain === undefined,
    });
  },
});
