import type { SQL } from "drizzle-orm";
import type { Context } from "hono";

import { and, eq, exists, inArray, not, or, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { ResolvedStaffPermissionSet } from "../permission-staff";
import type { AnnouncementPlacementKind, AnnouncementTarget } from "./const";
import type {
  AnnouncementPlacementResource,
  AnnouncementScopedAction,
  RegisteredAnnouncementPlacement,
} from "./placements";

import {
  core_announcements,
  core_announcements_targets,
} from "../../database/announcements";
import { manifest } from "../../manifest";
import { resolveStaffPermissions } from "../check-staff-permission";
import {
  hasStaffPermission,
  holdsStaffPermission,
  staffPermissionResources,
} from "../staff-permission";
import { ANNOUNCEMENT_TREE_SUFFIX } from "./const";
import {
  ANNOUNCEMENT_SCOPED_PERMISSIONS,
  announcementTreeResource,
  findAnnouncementPlacement,
} from "./placements";

/** A signed-in moderator acting from the ModeratorCP. */
export interface AnnouncementActor {
  set: ResolvedStaffPermissionSet;
  user: { id: number; roleId: number };
}

/** The core permission module of site-wide announcements. */
export const SITE_ANNOUNCEMENT_PERMISSIONS = {
  view: "can_view",
  manage: "can_manage",
  publish: "can_publish",
  archive: "can_archive",
} as const satisfies Record<AnnouncementScopedAction, string>;

const siteCheck = (action: AnnouncementScopedAction) => ({
  module: "announcements",
  permission: SITE_ANNOUNCEMENT_PERMISSIONS[action],
  plugin: manifest.id,
});

/** Whether the set holds `action` on site-wide notices. */
export const canOnSiteAnnouncements = (
  set: ResolvedStaffPermissionSet,
  action: AnnouncementScopedAction,
): boolean => hasStaffPermission(set, siteCheck(action));

const scopedCheck = (
  placement: RegisteredAnnouncementPlacement,
  action: AnnouncementScopedAction,
) => ({
  module: placement.definition.permissionModule,
  permission: ANNOUNCEMENT_SCOPED_PERMISSIONS[action],
  plugin: placement.pluginId,
});

/**
 * Resource ids that cover a target: with descendants, only a subtree grant on
 * the resource or an ancestor; without, the bare resource too.
 */
export const announcementTargetResources = (
  chain: readonly string[],
  includeDescendants: boolean,
): string[] => {
  const [self, ...ancestors] = chain;
  if (self === undefined) return [];
  const trees = [self, ...ancestors].map(announcementTreeResource);

  return includeDescendants ? trees : [self, ...trees];
};

/** Whether the set holds `action` on one target whose resource chain is `chain`. */
export const canOnAnnouncementTarget = (
  set: ResolvedStaffPermissionSet,
  placement: RegisteredAnnouncementPlacement,
  {
    action,
    chain,
    includeDescendants,
  }: {
    action: AnnouncementScopedAction;
    chain: readonly string[];
    includeDescendants: boolean;
  },
): boolean => {
  const check = scopedCheck(placement, action);

  return announcementTargetResources(chain, includeDescendants).some(id =>
    hasStaffPermission(set, {
      ...check,
      resource: { family: placement.definition.id, id },
    }),
  );
};

/** Whether the set holds any announcement permission at all, so the ModeratorCP lists the page. */
export const holdsAnyAnnouncementPermission = (
  c: Context,
  set: ResolvedStaffPermissionSet,
): boolean =>
  set.root ||
  holdsStaffPermission(set, siteCheck("view")) ||
  (c.get("core").announcements?.placements ?? []).some(placement =>
    holdsStaffPermission(set, scopedCheck(placement, "view")),
  );

/**
 * The signed-in moderator, from the member session only: an AdminCP session
 * is no substitute, and neither is a staff entry without announcement grants.
 *
 * @throws HTTPException 401 without a member session, 403 without any
 * announcement permission.
 */
export const requireAnnouncementActor = async (
  c: Context,
): Promise<AnnouncementActor> => {
  const user = c.get("user");
  if (!user) throw new HTTPException(401, { message: "Sign in first." });

  const set = await resolveStaffPermissions(c, { type: "moderator", user });
  if (!set.staff || !holdsAnyAnnouncementPermission(c, set)) {
    throw new HTTPException(403, { message: "Forbidden" });
  }

  return { set, user: { id: user.id, roleId: user.roleId } };
};

/** One target resolved against its registered family. */
export interface ResolvedAnnouncementTarget extends AnnouncementTarget {
  placement: RegisteredAnnouncementPlacement;
  resource: AnnouncementPlacementResource;
}

export interface AnnouncementPlacementCheck {
  /** Every target, in the order given, when all of them are known. */
  resolved: ResolvedAnnouncementTarget[];
  /** Targets the actor may not use for the action. */
  denied: AnnouncementTarget[];
  /** Targets naming an unregistered family, a missing resource, or descendants of a flat family. */
  unknown: AnnouncementTarget[];
}

/**
 * Resolves `targets` against the registered placement families, one `find`
 * per family. Unknown families and missing resources are reported, never
 * dropped - a selection that partly vanished must not quietly shrink.
 */
export const resolveAnnouncementTargets = async (
  c: Context,
  targets: readonly AnnouncementTarget[],
): Promise<{
  resolved: ResolvedAnnouncementTarget[];
  unknown: AnnouncementTarget[];
}> => {
  const byFamily = Map.groupBy(targets, target => target.family);
  const resolved: ResolvedAnnouncementTarget[] = [];
  const unknown: AnnouncementTarget[] = [];
  for (const [family, group] of byFamily) {
    const placement = findAnnouncementPlacement(c, family);
    if (!placement) {
      unknown.push(...group);
      continue;
    }
    const found = new Map(
      (
        await placement.definition.find(
          c,
          group.map(target => target.resourceId),
        )
      ).map(resource => [resource.id, resource]),
    );
    for (const target of group) {
      const resource = found.get(target.resourceId);
      if (
        !resource ||
        (target.includeDescendants && !placement.definition.hierarchical)
      ) {
        unknown.push(target);
        continue;
      }
      resolved.push({ ...target, placement, resource });
    }
  }

  const order = new Map(
    targets.map((target, index) => [
      `${target.family}|${target.resourceId}`,
      index,
    ]),
  );
  resolved.sort(
    (a, b) =>
      (order.get(`${a.family}|${a.resourceId}`) ?? 0) -
      (order.get(`${b.family}|${b.resourceId}`) ?? 0),
  );

  return { resolved, unknown };
};

/**
 * Whether the actor may perform `action` on a placement: on site-wide
 * notices for `site`, on every selected target (each with its
 * include-descendants choice) for `scoped`. A scoped placement with no
 * targets is denied, never widened.
 */
export const checkAnnouncementPlacement = async (
  c: Context,
  set: ResolvedStaffPermissionSet,
  {
    action,
    placement,
    targets,
  }: {
    action: AnnouncementScopedAction;
    placement: AnnouncementPlacementKind;
    targets: readonly AnnouncementTarget[];
  },
): Promise<AnnouncementPlacementCheck & { allowed: boolean }> => {
  if (placement === "site") {
    return {
      allowed: canOnSiteAnnouncements(set, action),
      denied: [],
      resolved: [],
      unknown: [],
    };
  }

  const { resolved, unknown } = await resolveAnnouncementTargets(c, targets);
  const denied = resolved
    .filter(
      target =>
        !canOnAnnouncementTarget(set, target.placement, {
          action,
          chain: target.resource.chain,
          includeDescendants: target.includeDescendants,
        }),
    )
    .map(({ family, includeDescendants, resourceId }) => ({
      family,
      includeDescendants,
      resourceId,
    }));

  return {
    allowed:
      targets.length > 0 && unknown.length === 0 && denied.length === 0,
    denied,
    resolved,
    unknown,
  };
};

/**
 * The resource ids of one family the set may `view` announcements in, with
 * subtree grants expanded to every resource below; `"all"` for an unscoped or
 * all-resources grant, `null` for none.
 */
const viewableResourcesOf = async (
  c: Context,
  set: ResolvedStaffPermissionSet,
  placement: RegisteredAnnouncementPlacement,
): Promise<"all" | null | string[]> => {
  const resources = staffPermissionResources(
    set,
    scopedCheck(placement, "view"),
    placement.definition.id,
  );
  if (resources === null || resources === "all") return resources;

  const direct = new Set<string>();
  const roots = new Set<string>();
  for (const id of resources) {
    if (id.endsWith(ANNOUNCEMENT_TREE_SUFFIX)) {
      roots.add(id.slice(0, -ANNOUNCEMENT_TREE_SUFFIX.length));
    } else direct.add(id);
  }
  if (roots.size > 0) {
    for (const resource of await placement.definition.list(c)) {
      if (resource.chain.some(id => roots.has(id))) direct.add(resource.id);
    }
  }

  return [...direct].sort();
};

/**
 * The SQL condition of the announcements a moderator may see in the
 * ModeratorCP: site-wide ones with the site `can_view`, scoped ones only when
 * every target is inside their `can_view_announcements` grants. A row with
 * one target outside them is hidden, list, search and detail alike.
 */
export const viewableAnnouncementsCondition = async (
  c: Context,
  set: ResolvedStaffPermissionSet,
): Promise<SQL | undefined> => {
  if (set.root) return undefined;

  const table = core_announcements;
  const targets = core_announcements_targets;
  const allowedTarget: SQL[] = [];
  for (const placement of c.get("core").announcements?.placements ?? []) {
    const resources = await viewableResourcesOf(c, set, placement);
    if (resources === null) continue;
    const ofFamily = eq(targets.family, placement.definition.id);
    allowedTarget.push(
      resources === "all"
        ? ofFamily
        : (and(ofFamily, inArray(targets.resourceId, resources)) ??
            sql`false`),
    );
  }

  const conditions: SQL[] = [];
  if (canOnSiteAnnouncements(set, "view")) {
    conditions.push(eq(table.placement, "site"));
  }
  if (allowedTarget.length > 0) {
    const anyTarget = c
      .get("db")
      .select({ one: sql`1` })
      .from(targets)
      .where(eq(targets.announcementId, table.id));
    const outside = c
      .get("db")
      .select({ one: sql`1` })
      .from(targets)
      .where(
        and(
          eq(targets.announcementId, table.id),
          not(or(...allowedTarget) ?? sql`false`),
        ),
      );
    const scoped = and(
      eq(table.placement, "scoped"),
      exists(anyTarget),
      not(exists(outside)),
    );
    if (scoped) conditions.push(scoped);
  }

  return or(...conditions) ?? sql`false`;
};
