import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { isValidNavigationHref } from "@/lib/navigation-href";
import { SITE_NAVIGATION_IMAGE } from "@/lib/site-navigation";
import { fileBody, json } from "@/modules/openapi";

export const uploadSiteNavigationImageAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.site_navigation.canManage,
  route: {
    method: "post",
    path: "/navigation/images",
    description:
      "Upload a public featured card image. Save the navigation to publish it in a dropdown (Admin only).",
    request: { body: fileBody },
    responses: {
      200: json(z.object({ url: z.string() }), "Public card image"),
      400: json(
        z.object({ code: z.literal("INVALID_UPLOAD") }),
        "Unsupported image or size",
      ),
    },
  },
  handler: async c => {
    const admin = c.get("admin");
    if (!admin) throw new HTTPException(403);
    const { file } = c.req.valid("form");
    try {
      const stored = await c.get("storage").upload({
        ...SITE_NAVIGATION_IMAGE,
        file,
        folder: "navigation",
        metadata: { source: "site-navigation" },
        userId: admin.user.id,
      });
      // A card is about 300px wide. Prefer the double-density copy when available.
      const url =
        stored.variants.find(variant => variant.width === 640)?.url ??
        stored.url;
      if (!isValidNavigationHref(url)) throw new HTTPException(500);

      return c.json({ url }, 200);
    } catch (error) {
      if (error instanceof HTTPException && error.status === 400) {
        return c.json({ code: "INVALID_UPLOAD" as const }, 400);
      }
      throw error;
    }
  },
});
