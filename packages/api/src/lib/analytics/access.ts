/**
 * What one admin's reports may count. Decided once per request, before any
 * ranking, paging or summing: what is not in here never reaches a query.
 */
import type { SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Context } from "hono";

import { and, eq, inArray, or, sql } from "drizzle-orm";

import type { ContentAccessActor } from "@/content/access/policy";
import type { ContentIdStrategy } from "@/content/ids";

import { loadContentAccessActors } from "@/content/access/server/actor";
import { contentAccessCondition } from "@/content/access/server/source";
import { contentDefinitionOf } from "@/content/server/model";
import { core_moderation_reports } from "@/database/moderation";
import { resolveStaffPermissions } from "@/lib/check-staff-permission";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { hasStaffPermission } from "@/lib/staff-permission";
import { manifest } from "@/manifest";

import type { AnalyticsReportId } from "./contract";
import type { RegisteredAnalyticsReport } from "./plugin-report";
import type {
  AnalyticsItemLabel,
  AnalyticsSourceRead,
  AnalyticsViewer,
  RegisteredAnalyticsSource,
} from "./sources";

import { analyticsSourceKey } from "./sources";

/** A source this admin may count, with its SQL already limited to them. */
export interface AuthorizedAnalyticsSource {
  contentTypeId: string;
  describe: (
    ids: readonly string[],
  ) => Promise<ReadonlyMap<string, AnalyticsItemLabel>>;
  idStrategy: ContentIdStrategy;
  key: string;
  kind: "reply" | "root";
  pluginId: string;
  /** Whether members can react to these items. */
  reactions: boolean;
  read: AnalyticsSourceRead;
  registered: RegisteredAnalyticsSource;
  /** Whether the site counts views of these items. */
  views: boolean;
}

export interface AnalyticsAccess {
  reports: RegisteredAnalyticsReport[];
  canExport: boolean;
  canViewModeration: boolean;
  /** A whole content type is left out. */
  restricted: boolean;
  sources: AuthorizedAnalyticsSource[];
  viewer: AnalyticsViewer;
}

/** The admin's permission set, from the AdminCP session. */
const adminPermissions = async (c: Context) => {
  const user = c.get("admin")?.user;
  if (!user) throw new Error("Analytics needs an AdminCP session.");

  return {
    set: await resolveStaffPermissions(c, { type: "admin", user }),
    user,
  };
};

const staffRefArgs = ({
  module,
  permission,
  plugin,
}: (typeof coreStaffPermissions.admin.analytics)[keyof typeof coreStaffPermissions.admin.analytics]) => ({
  module,
  permission,
  plugin,
});

/**
 * What the signed-in admin may count and do: their sources with the SQL that
 * limits them, and the analytics permissions. Read again on every request.
 *
 * @throws When a source fails: totals without it would look complete.
 */
export const loadAnalyticsAccess = async (
  c: Context,
): Promise<AnalyticsAccess> => {
  const { set, user } = await adminPermissions(c);
  const actors = await loadContentAccessActors(c, [user.id]);
  const actor: ContentAccessActor = actors.get(user.id) ?? { kind: "guest" };
  const viewer: AnalyticsViewer = { actor, all: set.root };
  const { analytics, contentTypes } = c.get("core");

  let restricted = false;
  const sources = await Promise.all(
    analytics.sources.map(async registered => {
      const { definition, pluginId } = registered;
      const key = analyticsSourceKey(registered);
      const type = contentTypes.find(
        entry => entry.definition.id === definition.contentTypeId,
      )?.definition;
      if (!type) {
        throw new Error(
          `Analytics source "${key}" counts "${definition.contentTypeId}", which is not registered.`,
        );
      }
      if (
        !hasStaffPermission(set, {
          module: type.permissionModule,
          permission: "can_view",
          plugin: pluginId,
        })
      ) {
        restricted = true;

        return null;
      }

      let read: AnalyticsSourceRead | null;
      try {
        read = await definition.read(c, viewer);
      } catch (error) {
        // Totals without one source would look complete, so nothing is shown.
        throw new Error(`Analytics source "${key}" failed.`, { cause: error });
      }
      if (!read) return null;

      return {
        contentTypeId: definition.contentTypeId,
        describe: async ids =>
          ids.length === 0
            ? new Map()
            : await definition.describe(c, { ids, viewer }),
        idStrategy: type.idStrategy,
        key,
        kind: definition.kind,
        pluginId,
        reactions: type.reactions.enabled,
        read,
        registered,
        views: type.views.enabled,
      } satisfies AuthorizedAnalyticsSource;
    }),
  );

  const { canView, canExport, canViewModeration } =
    coreStaffPermissions.admin.analytics;

  const visible = sources.filter(source => source !== null);
  const keys = new Set(visible.map(source => source.key));
  const reports = (analytics.reports ?? []).filter(
    ({ definition, info }) =>
      (!definition.permission ||
        hasStaffPermission(set, definition.permission)) &&
      info.sourceKeys.every(key => keys.has(key)),
  );
  return {
    reports,
    canExport:
      hasStaffPermission(set, staffRefArgs(canView)) &&
      hasStaffPermission(set, staffRefArgs(canExport)),
    canViewModeration: hasStaffPermission(set, staffRefArgs(canViewModeration)),
    restricted,
    sources: visible,
    viewer,
  };
};

/** The reports the admin may open, in menu order. */
export const analyticsReportsOf = ({
  canViewModeration,
  reports,
  sources,
}: Pick<
  AnalyticsAccess,
  "canViewModeration" | "sources" | "reports"
>): AnalyticsReportId[] => [
  "overview",
  "members",
  "retention",
  ...(sources.length > 0 ? (["content"] as const) : []),
  ...reports.map(({ info }) => info.id),
  ...(canViewModeration ? (["moderation"] as const) : []),
];

const SAFE_INTEGER_ID = "^[1-9][0-9]{0,17}$";
const UUID_ID =
  "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";

/**
 * A stored text id as the content type's own id, so a join can use its primary
 * key. An id that is not one (old or foreign data) becomes null and matches
 * nothing instead of failing the query.
 */
export const typedContentId = (id: SQL, strategy: ContentIdStrategy): SQL =>
  strategy === "uuid"
    ? sql`(case when ${id} ~ ${sql.raw(`'${UUID_ID}'`)} then ${id}::uuid end)`
    : sql`(case when ${id} ~ ${sql.raw(`'${SAFE_INTEGER_ID}'`)} then ${id}::bigint end)`;

/**
 * The moderation reports the admin may count, as a condition on
 * `core_moderation_reports`: those of installed plugins, about content types
 * whose AdminCP `can_view` they hold, and about records their roles may read.
 * A record that is gone has no section left to check, so only root counts it.
 */
export const countableReportsCondition = async (
  c: Context,
  viewer: AnalyticsViewer,
): Promise<{ condition: SQL | undefined; restricted: boolean }> => {
  const table = core_moderation_reports;
  const { contentModels, contentTypes, plugins } = c.get("core");
  const installed = inArray(table.pluginId, [
    manifest.id,
    ...plugins.map(({ id }) => id),
  ]);
  if (viewer.all) return { condition: installed, restricted: false };

  const { set } = await adminPermissions(c);
  let restricted = false;
  const isContent = contentTypes.length
    ? inArray(
        table.targetType,
        contentTypes.map(({ definition }) => definition.id),
      )
    : sql`false`;
  const allowed: (SQL | undefined)[] = [sql`not ${isContent}`];
  for (const { definition, pluginId } of contentTypes) {
    if (
      !hasStaffPermission(set, {
        module: definition.permissionModule,
        permission: "can_view",
        plugin: pluginId,
      })
    ) {
      restricted = true;
      continue;
    }
    const model = contentModels.find(
      entry => contentDefinitionOf(entry.model).id === definition.id,
    )?.model;
    const readable = model
      ? await contentAccessCondition(c, model, "read", viewer.actor)
      : undefined;
    const ofType = eq(table.targetType, definition.id);
    if (!model || !readable) {
      allowed.push(ofType);
      continue;
    }
    restricted = true;
    const { id } = model.columns as Record<string, PgColumn>;
    const records: PgTable = model.table;
    allowed.push(
      and(
        ofType,
        sql`exists (select 1 from ${records} where ${id} = ${typedContentId(sql`${table.targetId}`, definition.idStrategy)} and ${readable})`,
      ),
    );
  }

  return { condition: and(installed, or(...allowed)), restricted };
};
