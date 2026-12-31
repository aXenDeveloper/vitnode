import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { and, eq, inArray, isNull, ne, not, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import {
  core_moderation_report_events,
  core_moderation_reports,
} from "@/database/moderation";
import { core_users } from "@/database/users";
import { MODERATION_PERMISSIONS } from "@/lib/moderation/const";

import type { ResolvedStaffPermissionSet } from "../permission-staff";
import type { RegisteredReportTarget } from "./targets";

import { resolveStaffPermissions } from "../check-staff-permission";
import {
  hasStaffPermission,
  staffPermissionResources,
} from "../staff-permission";
import { findReportTarget } from "./registry";

export interface ModeratorContext {
  set: ResolvedStaffPermissionSet;
  user: { id: number; roleId: number };
}

export const requireModerator = async (
  c: Context,
): Promise<ModeratorContext> => {
  const user = c.get("user");
  if (!user) throw new HTTPException(401, { message: "Sign in first." });

  const set = await resolveStaffPermissions(c, { type: "moderator", user });
  if (!set.staff) throw new HTTPException(403, { message: "Forbidden" });

  return { set, user };
};

export interface ReportScopeRef {
  pluginId: string;
  scopeId: null | string;
  targetType: string;
}

export const canOnReport = (
  c: Context,
  set: ResolvedStaffPermissionSet,
  report: ReportScopeRef,
  permission: string,
): boolean => {
  if (set.root) return true;

  const target = findReportTarget(c.get("core").moderation, {
    pluginId: report.pluginId,
    type: report.targetType,
  });
  if (!target) return false;

  return hasStaffPermission(set, {
    module: target.definition.permissionModule,
    permission,
    plugin: target.pluginId,
    ...(target.definition.scope
      ? {
          resource: {
            family: target.definition.scope,
            id: report.scopeId ?? "",
          },
        }
      : {}),
  });
};

type ReportRow = typeof core_moderation_reports.$inferSelect;

/** The members who wrote the reported content, as the snapshot recorded them. */
export const reportAuthorIds = ({
  snapshot,
}: Pick<ReportRow, "snapshot">): number[] =>
  Array.isArray(snapshot.authors)
    ? snapshot.authors.flatMap(author =>
        typeof author.id === "number" ? [author.id] : [],
      )
    : [];

/**
 * Whether someone else reported what this moderator wrote. They may not see or
 * handle such a report, which names the reporter. A root role still may.
 */
export const isReportedAuthor = (
  moderator: ModeratorContext,
  report: Pick<ReportRow, "reporterId" | "snapshot">,
): boolean =>
  !moderator.set.root &&
  report.reporterId !== moderator.user.id &&
  reportAuthorIds(report).includes(moderator.user.id);

/** Leaves out the reports {@link isReportedAuthor} is `true` for. */
export const notReportedAuthorCondition = (
  moderator: ModeratorContext,
): SQL | undefined => {
  if (moderator.set.root) return undefined;
  const { reporterId, snapshot } = core_moderation_reports;

  return or(
    eq(reporterId, moderator.user.id),
    not(
      sql`jsonb_path_exists(${snapshot}, '$.authors[*] ? (@.id == $author)', ${sql.param({ author: moderator.user.id })}::jsonb)`,
    ),
  );
};

/**
 * The reports a moderator may see: those of the content types and scopes their
 * `can_view_reports` covers, without the ones about their own content.
 */
export const viewableReportsCondition = (
  c: Context,
  moderator: ModeratorContext,
): SQL | undefined => {
  const { set } = moderator;
  if (set.root) return undefined;

  const table = core_moderation_reports;
  const conditions: (SQL | undefined)[] = [];
  for (const target of c.get("core").moderation?.targets ?? []) {
    const family = target.definition.scope;
    const resources = staffPermissionResources(
      set,
      {
        module: target.definition.permissionModule,
        permission: MODERATION_PERMISSIONS.viewReports,
        plugin: target.pluginId,
      },
      family ?? "",
    );
    if (resources === null) continue;

    const ofTarget = and(
      eq(table.pluginId, target.pluginId),
      eq(table.targetType, target.definition.type),
    );
    conditions.push(
      resources === "all" || !family
        ? ofTarget
        : and(
            ofTarget,
            eq(table.scopeFamily, family),
            inArray(table.scopeId, resources),
          ),
    );
  }

  return conditions.length > 0
    ? and(or(...conditions), notReportedAuthorCondition(moderator))
    : eq(table.id, 0);
};

interface ReportVersion {
  id: number;
  version: number;
}
const REPORT_BATCH = 250;

// Keep each report's optimistic lock paired with its own id, even when
// reports for the same target have gone through different workflows.
const reportBatch = (rows: ReportVersion[], offset: number) => {
  const { id, version } = core_moderation_reports;
  const groups = Map.groupBy(
    rows.slice(offset, offset + REPORT_BATCH),
    row => row.version,
  );
  return (
    or(
      ...[...groups].map(([expected, batch]) =>
        and(
          eq(version, expected),
          inArray(
            id,
            batch.map(row => row.id),
          ),
        ),
      ),
    ) ?? sql`false`
  );
};

export const syncReportTargetScope = async (
  c: Context,
  { target, targetId }: { target: RegisteredReportTarget; targetId: string },
): Promise<null | string | undefined> => {
  const { definition, pluginId } = target;
  if (!definition.scope || !definition.resolveScope) return null;

  const current = await definition.resolveScope(c, targetId);
  if (current === undefined) return undefined;

  const db = c.get("db");
  const table = core_moderation_reports;
  const { id, version, status, assigneeId, scopeId } = table;
  const stale = await db
    .select({ id, version })
    .from(table)
    .where(
      and(
        eq(table.pluginId, pluginId),
        eq(table.targetType, definition.type),
        eq(table.targetId, targetId),
        or(isNull(scopeId), ne(scopeId, current)),
      ),
    );
  const nextVersion = sql`${version} + 1`;
  const assigned = new Map<number, ReportVersion[]>();
  for (let i = 0; i < stale.length; i += REPORT_BATCH) {
    // Batch by batch, so a target with many reports uses one connection.
    // react-doctor-disable-next-line react-doctor/async-await-in-loop
    const moved = await db
      .update(table)
      .set({
        scopeFamily: definition.scope,
        scopeId: current,
        version: nextVersion,
      })
      .where(reportBatch(stale, i))
      .returning({ assigneeId, id, status, version });
    for (const row of moved) {
      if (row.assigneeId === null || row.status === "done") continue;
      const group = assigned.get(row.assigneeId);
      if (group) group.push(row);
      else assigned.set(row.assigneeId, [row]);
    }
  }
  if (!assigned.size) return current;

  const users = await db
    .select({ id: core_users.id, roleId: core_users.roleId })
    .from(core_users)
    .where(inArray(core_users.id, [...assigned.keys()]));

  const byId = new Map(users.map(user => [user.id, user]));
  const ref = { pluginId, scopeId: current, targetType: definition.type };
  for (const [previousAssigneeId, reports] of assigned) {
    const user = byId.get(previousAssigneeId);
    if (user) {
      const set = await resolveStaffPermissions(c, { type: "moderator", user });
      if (canOnReport(c, set, ref, MODERATION_PERMISSIONS.manageReports))
        continue;
    }

    await db.transaction(async tx => {
      for (let i = 0; i < reports.length; i += REPORT_BATCH) {
        // One connection: a transaction runs its queries in order anyway.
        // react-doctor-disable-next-line react-doctor/async-await-in-loop
        const updated = await tx
          .update(table)
          .set({ assigneeId: null, status: "new", version: nextVersion })
          .where(
            and(reportBatch(reports, i), eq(assigneeId, previousAssigneeId)),
          )
          .returning({ id });
        if (!updated.length) continue;
        await tx.insert(core_moderation_report_events).values(
          updated.map(row => ({
            actorId: null,
            data: { previousAssigneeId, reason: "lost_access" },
            reportId: row.id,
            type: "unassigned" as const,
          })),
        );
      }
    });
  }
  return current;
};

export const syncModerationReportScope = async (
  c: Context,
  {
    pluginId,
    targetId,
    targetType,
  }: { pluginId: string; targetId: string; targetType: string },
): Promise<void> => {
  const target = findReportTarget(c.get("core").moderation, {
    pluginId,
    type: targetType,
  });
  if (!target) return;

  await syncReportTargetScope(c, { target, targetId });
};
