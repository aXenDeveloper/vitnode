import { z } from "zod";

import { buildRoute } from "@/builders";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { authorOf } from "@/lib/installed-plugins";
import { manifest } from "@/manifest";
import { json } from "@/modules/openapi";

const registrationSchema = z
  .object({
    checks: z
      .array(
        z.object({
          id: z.string(),
          installed: z.string().nullable(),
          range: z.string().nullable(),
          status: z.enum(["compatible", "incompatible", "missing", "unknown"]),
        }),
      )
      .optional(),
    version: z.string().nullable(),
  })
  .nullable();

const authorSchema = z
  .object({
    name: z.string(),
    url: z.string().nullable(),
  })
  .nullable();

export const listPluginsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.plugins.canView,
  route: {
    method: "get",
    description:
      "The plugins this application is configured with, from its build-generated metadata",
    path: "/",
    responses: {
      200: json(
        z.object({
          core: z.object({
            author: authorSchema,
            license: z.string().nullable(),
            version: z.string(),
          }),
          frontendInventory: z.boolean(),
          plugins: z.array(
            z.object({
              id: z.string(),
              title: z.string(),
              icon: z.string().nullable(),
              description: z.string().nullable(),
              author: authorSchema,
              license: z.string().nullable(),
              version: z.string().nullable(),
              versionMismatch: z.boolean(),
              registrations: z.object({
                api: registrationSchema,
                frontend: registrationSchema,
              }),
            }),
          ),
        }),
        "Installed plugins",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: c => {
    const { frontendInventory, plugins } = c.get("core").installedPlugins;

    return c.json({
      core: {
        author: authorOf(manifest),
        license: manifest.license,
        version: manifest.version,
      },
      frontendInventory,
      plugins,
    });
  },
});
