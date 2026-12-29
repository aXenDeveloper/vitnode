import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { json, jsonBody } from "@/modules/openapi";

import { assertCanEditAdminTarget } from "../lib/assert-edit-user-permission";
import { inspectMergeMember, validMergePair } from "../lib/merge-preview";
import {
  parseEntityId,
  USER_NOT_FOUND,
  userNotFoundResponse,
  zodTargetUserParams,
} from "../lib/target-user";

const member = z.object({
  id: z.number(),
  name: z.string(),
  verified: z.boolean(),
  files: z.number(),
  reactions: z.number(),
  followers: z.number(),
  following: z.number(),
  connections: z.number(),
  staff: z.boolean(),
  held: z.boolean(),
  sanctions: z.boolean(),
  payments: z.boolean(),
  pendingDeletion: z.boolean(),
});

const contribution = z.object({
  records: z.number().int().nonnegative(),
  conflicts: z.number().int().nonnegative(),
});

export const previewAccountMergeAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.users.canPreviewMerge,
  confirmIdentity: true,
  route: {
    method: "post",
    path: "/{id}/merge-preview",
    description: "Compare two member accounts without transferring data.",
    request: {
      params: zodTargetUserParams,
      body: jsonBody(
        z.object({ targetId: z.number().int().min(1).max(2_147_483_647) }),
      ),
    },
    responses: {
      200: json(
        z.object({
          source: member,
          target: member,
          reports: z.array(contribution.extend({ pluginId: z.string() })),
          previewOnly: z.literal(true),
        }),
        "Read-only comparison of selected account records",
      ),
      400: json(z.object({ error: z.string() }), "Invalid account pair"),
      403: { description: "Access denied" },
      404: userNotFoundResponse,
    },
  },
  handler: async c => {
    const sourceId = parseEntityId(c.req.valid("param").id);
    const { targetId } = c.req.valid("json");
    const adminId = c.get("admin")?.user.id;
    if (!adminId || !sourceId || !validMergePair(adminId, sourceId, targetId))
      return c.json({ error: "Invalid account pair" }, 400);

    await assertCanEditAdminTarget(c, sourceId);
    await assertCanEditAdminTarget(c, targetId);

    const source = await inspectMergeMember(c, sourceId);
    const target = await inspectMergeMember(c, targetId);
    if (!source || !target) return c.json(USER_NOT_FOUND, 404);

    const reports: (z.infer<typeof contribution> & { pluginId: string })[] = [];
    for (const { pluginId, previewMerge } of c.get("core").personalData) {
      if (!previewMerge) continue;
      const result = await previewMerge({ c, sourceId, targetId });
      reports.push({ pluginId, ...contribution.parse(result) });
    }

    await writeAuditLog(c, {
      action: "user.merge_previewed",
      metadata: { targetUserId: targetId },
      target: { id: sourceId, type: "user" },
    });

    c.header("Cache-Control", "private, no-store");
    return c.json({ source, target, reports, previewOnly: true as const }, 200);
  },
});
