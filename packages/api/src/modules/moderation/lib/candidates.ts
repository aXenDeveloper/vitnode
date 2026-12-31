import type { Context } from "hono";

import { eq, inArray, or } from "drizzle-orm";

import type { ReportScopeRef } from "@/lib/moderation/access";

import { core_moderators_permissions } from "@/database/moderators";
import { core_roles } from "@/database/roles";
import { core_users, core_users_secondary_roles } from "@/database/users";
import { loadStaffPermissionsOfUsers } from "@/lib/check-staff-permission";
import { canOnReport, isReportedAuthor } from "@/lib/moderation/access";
import { MODERATION_PERMISSIONS } from "@/lib/moderation/const";

import type { ReportRow } from "./reports";

const LIMIT = 100;

export const listModeratorCandidates = async (c: Context) => {
  const db = c.get("db");
  const staff = core_moderators_permissions;
  const roles = db.$with("moderator_roles").as(
    db
      .select({ roleId: staff.roleId })
      .from(staff)
      .unionAll(
        db
          .select({ roleId: core_roles.id })
          .from(core_roles)
          .where(eq(core_roles.root, true)),
      ),
  );
  const roleIds = db.select({ roleId: roles.roleId }).from(roles);
  const secondary = core_users_secondary_roles;
  return await db
    .with(roles)
    .select({
      id: core_users.id,
      roleId: core_users.roleId,
    })
    .from(core_users)
    .where(
      or(
        inArray(core_users.id, db.select({ userId: staff.userId }).from(staff)),
        inArray(core_users.roleId, roleIds),
        inArray(
          core_users.id,
          db
            .select({ userId: secondary.userId })
            .from(secondary)
            .where(inArray(secondary.roleId, roleIds)),
        ),
      ),
    )
    .limit(LIMIT);
};

/** Check live grants for a page without changing candidate order. */
export const eligibleReportAssignees = async (
  c: Context,
  report: Pick<ReportRow, "reporterId" | "snapshot"> & ReportScopeRef,
  candidates: readonly { id: number; roleId: number }[],
): Promise<number[]> => {
  const sets = await loadStaffPermissionsOfUsers(c, {
    type: "moderator",
    userIds: candidates.map(user => user.id),
  });

  return candidates.flatMap(user => {
    const set = sets.get(user.id);
    if (!set?.staff || isReportedAuthor({ set, user }, report)) return [];

    return canOnReport(c, set, report, MODERATION_PERMISSIONS.manageReports)
      ? [user.id]
      : [];
  });
};
