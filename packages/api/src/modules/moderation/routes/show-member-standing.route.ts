import { z } from "@hono/zod-openapi";
import { HTTPException } from "hono/http-exception";

import type { WarningPermission } from "@/lib/moderation/warnings/access";

import { buildRoute } from "@/builders";
import { requireModerator } from "@/lib/moderation/access";
import { WARNING_PERMISSIONS } from "@/lib/moderation/warnings";
import {
  canWarnAnywhere,
  hasWarningPermission,
  warningTargetRefusal,
} from "@/lib/moderation/warnings/access";
import { json } from "@/modules/openapi";

import { loadReportPeople } from "../lib/people";
import { loadMember } from "../lib/sanctions";
import { loadActivePoints } from "../lib/warnings";
import {
  inheritedSanctionSchema,
  loadInheritedSanctions,
  loadUserSanctions,
  loadUserWarnings,
  sanctionSchema,
  serializeSanctions,
  serializeStaffWarnings,
  staffWarningSchema,
} from "../lib/warnings-view";
import { errorSchema, reportPersonSchema } from "../moderation.schema";
import { commonResponses, idParams } from "../warnings.schema";

export const memberStandingRoute = buildRoute({
  route: {
    method: "get",
    path: "/members/{id}",
    description:
      "A member's standing for the ModCP: global active points, the warnings this moderator may see and, with `can_view_sanctions`, their sanctions and those of their roles",
    request: { params: idParams },
    responses: {
      200: json(
        z.object({
          user: reportPersonSchema,
          activePoints: z.number(),
          hiddenWarnings: z.number(),
          warnings: z.array(staffWarningSchema),
          sanctions: z.array(sanctionSchema).nullable(),
          /** Active sanctions of the member's roles. */
          inherited: z.array(inheritedSanctionSchema).nullable(),
          permissions: z.object({
            inspectIps: z.boolean(),
            revealIps: z.boolean(),
            reviewAccounts: z.boolean(),
            warn: z.boolean(),
            revoke: z.boolean(),
            viewSanctions: z.boolean(),
            manageSanctions: z.boolean(),
            /** They may sanction this member: not themselves, nor protected staff. */
            sanction: z.boolean(),
            viewLog: z.boolean(),
          }),
        }),
        "The member's standing",
      ),
      401: commonResponses[401],
      403: { description: "Not a moderator" },
      404: json(errorSchema, "No such member"),
    },
  },
  handler: async c => {
    const moderator = await requireModerator(c);
    const { id } = c.req.valid("param");
    const has = (permission: WarningPermission) =>
      hasWarningPermission(moderator.set, permission);
    if (!has(WARNING_PERMISSIONS.view) && !canWarnAnywhere(c, moderator.set)) {
      throw new HTTPException(403, { message: "Forbidden" });
    }

    const people = await loadReportPeople(c, [id]);
    const user = people.get(id);
    if (!user) return c.json({ error: "not_found" }, 404);

    const now = new Date();
    const viewSanctions = has(WARNING_PERMISSIONS.viewSanctions);
    const manageSanctions = has(WARNING_PERMISSIONS.manageSanctions);
    const mayRevoke = has(WARNING_PERMISSIONS.revoke);
    const [rows, sanctionRows, activePoints, inherited, target] =
      await Promise.all([
        loadUserWarnings(c, id),
        viewSanctions ? loadUserSanctions(c, id) : null,
        loadActivePoints(c.get("db"), id, now),
        viewSanctions ? loadInheritedSanctions(c, id) : null,
        manageSanctions || mayRevoke ? loadMember(c, id) : null,
      ]);
    const warnings = await serializeStaffWarnings(c, moderator, rows, now);
    const refusal = target
      ? await warningTargetRefusal(c, moderator, target)
      : "protected";

    return c.json(
      {
        user,
        activePoints,
        hiddenWarnings: rows.length - warnings.length,
        warnings,
        sanctions: sanctionRows
          ? await serializeSanctions(c, sanctionRows, now)
          : null,
        inherited,
        permissions: {
          inspectIps: has(WARNING_PERMISSIONS.inspectIps),
          revealIps: has(WARNING_PERMISSIONS.revealIps),
          reviewAccounts: has(WARNING_PERMISSIONS.reviewAccounts),
          warn: has(WARNING_PERMISSIONS.warn) && id !== moderator.user.id,
          revoke:
            mayRevoke &&
            refusal !== "self" &&
            (refusal === null || moderator.set.root),
          viewSanctions,
          manageSanctions,
          sanction: manageSanctions && refusal === null,
          viewLog: has(WARNING_PERMISSIONS.view),
        },
      },
      200,
    );
  },
});
