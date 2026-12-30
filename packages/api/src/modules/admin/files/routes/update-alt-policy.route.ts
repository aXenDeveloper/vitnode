import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { buildRoute } from "@/builders";
import { core_files } from "@/database/files";
import { notConfidentialFile } from "@/lib/confidential-files";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json, jsonBody } from "@/modules/openapi";

import { zodAltPolicy } from "../alt.schema";

export const updateFileAltPolicyAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.files.canEditAlt,
  route: {
    method: "put",
    description:
      "Choose whether automatic ALT may describe this file: automatic, manual only, or disabled (never sent to an external AI).",
    path: "/{id}/alt-policy",
    request: {
      params: z.object({ id: z.coerce.number().int() }),
      body: jsonBody(z.object({ altPolicy: zodAltPolicy })),
    },
    responses: {
      200: json(z.object({ ok: z.literal(true) }), "Saved"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { altPolicy } = c.req.valid("json");
    await c
      .get("db")
      .update(core_files)
      .set({ altPolicy })
      .where(and(eq(core_files.id, id), notConfidentialFile()));

    return c.json({ ok: true as const }, 200);
  },
});
