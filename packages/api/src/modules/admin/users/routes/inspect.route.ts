import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { and, eq, inArray, gt } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { PermissionStaffType } from "@/lib/permission-staff";

import { buildRoute } from "@/builders";
import { CONTENT_ACCESS_ACTIONS } from "@/content/access/const";
import { decideContentAccess } from "@/content/access/policy";
import { zodContentAccessRequirement } from "@/content/access/schemas";
import { loadContentAccessActors } from "@/content/access/server/actor";
import {
  contentAccessChainOf,
  listContentAccessFamilies,
  loadContentAccessFamilyState,
  requirementsOfScope,
} from "@/content/access/server/families";
import { contentContainerScopeResources } from "@/content/containers/server/policy";
import { core_content_containers as containers } from "@/database/content-containers";
import {
  assertStaffPermission,
  checkStaffPermission,
  inspectStaffGrants,
} from "@/lib/check-staff-permission";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { hasStaffPermission } from "@/lib/staff-permission";
import { manifest } from "@/manifest";
import { json } from "@/modules/openapi";

const params = z.object({
  id: z.coerce.number().int().positive().max(2147483647),
});
const scope = z.object({
  id: z.number(),
  name: z.string(),
  definitionId: z.string(),
});
const path = "/{id}/permissions";
const permission = coreStaffPermissions.admin.users.canInspectPermissions;
const headers = { "Cache-Control": "private, no-store" };

const visibleFamilies = async (c: Context) => {
  await assertStaffPermission(c, {
    type: "admin",
    ...coreStaffPermissions.admin.users.canView,
  });
  const visible = await Promise.all(
    listContentAccessFamilies(c).map(async family =>
      family.container &&
      (await checkStaffPermission(c, {
        type: "admin",
        plugin: family.pluginId,
        module: family.container.admin.permissionModule,
        permission: "can_view",
      }))
        ? family
        : null,
    ),
  );
  return visible.filter(family => family !== null);
};

const PAGE_SIZE = 50;

export const inspectScopesRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "get",
    path: "/{id}/permission-scopes",
    description: "Browse the containers this administrator may inspect",
    request: {
      params,
      query: z.object({
        after: z.coerce.number().int().nonnegative().max(2147483647).optional(),
      }),
    },
    responses: {
      200: json(
        z.object({ items: z.array(scope), next: z.number().nullable() }),
        "A page of available scopes",
      ),
      403: { description: "Access denied" },
    },
  },
  handler: async c => {
    const visible = await visibleFamilies(c);
    const rows = visible.length
      ? await c
          .get("db")
          .select({
            id: containers.id,
            name: containers.name,
            definitionId: containers.definitionId,
          })
          .from(containers)
          .where(
            and(
              gt(containers.id, c.req.valid("query").after ?? 0),
              inArray(
                containers.definitionId,
                visible.map(f => f.id),
              ),
            ),
          )
          .orderBy(containers.id)
          .limit(PAGE_SIZE + 1)
      : [];
    return c.json(
      {
        items: rows.slice(0, PAGE_SIZE),
        next: rows.length > PAGE_SIZE ? rows[PAGE_SIZE - 1].id : null,
      },
      200,
      headers,
    );
  },
});

const explainStaff = async (
  c: Context,
  type: PermissionStaffType,
  userId: number,
  roleIds: number[],
  familyId: string | undefined,
  resources: string[],
) => {
  const module = type === "admin" ? "staff_admins" : "staff_moderators";
  // A staff entry's grants already require Edit in the corresponding editor.
  if (
    !(await checkStaffPermission(c, {
      type: "admin",
      module,
      permission: "can_edit",
      plugin: manifest.id,
    }))
  )
    return null;
  const { resolved, entries, roots } = await inspectStaffGrants(c, {
    type,
    userId,
    roleIds,
  });
  const checks = (c.get("core").permissionStaff ?? []).flatMap(plugin =>
    Object.entries(plugin[type]).flatMap(([name, permissions]) =>
      permissions.flatMap(entry => {
        if (entry.scope && entry.scope !== familyId) return [];
        const key = {
          module: name,
          permission: entry.permission,
          plugin: plugin.pluginId,
        };
        const family = entry.scope;
        const targets = family
          ? resources.map(id => ({ ...key, resource: { family, id } }))
          : [key];
        const allowed = targets.some(check =>
          hasStaffPermission(resolved, check),
        );
        const sources = allowed
          ? entries.filter(grant =>
              targets.some(check =>
                hasStaffPermission(
                  {
                    root: grant.unrestricted,
                    permissions: grant.permissions ?? [],
                  },
                  check,
                ),
              ),
            )
          : [];
        return [
          {
            ...key,
            allowed,
            byUser: sources.some(source => source.userId === userId),
            roles: [
              ...new Set([
                ...roots,
                ...sources.flatMap(source =>
                  source.roleId == null ? [] : [source.roleId],
                ),
              ]),
            ],
          },
        ];
      }),
    ),
  );
  return { type, checks };
};

export const inspectPermissionsRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "get",
    path,
    description:
      "Explain one member’s effective permissions and guest access without creating a session for them",
    request: {
      params,
      query: z.object({
        container: z.coerce
          .number()
          .int()
          .positive()
          .max(2147483647)
          .optional(),
      }),
    },
    responses: {
      200: json(
        z.object({
          roles: z.array(z.number()),
          access: z.array(
            z.object({
              action: z.enum(CONTENT_ACCESS_ACTIONS),
              allowed: z.boolean(),
              guest: z.boolean(),
              requirements: z.array(
                zodContentAccessRequirement.extend({
                  allowed: z.boolean(),
                  matched: z.array(z.number()),
                }),
              ),
            }),
          ),
          staff: z.array(
            z.object({
              type: z.enum(["admin", "moderator"]),
              checks: z.array(
                z.object({
                  plugin: z.string(),
                  module: z.string(),
                  permission: z.string(),
                  allowed: z.boolean(),
                  byUser: z.boolean(),
                  roles: z.array(z.number()),
                }),
              ),
            }),
          ),
        }),
        "Live permission decisions",
      ),
      403: { description: "Access denied" },
      404: { description: "Member or scope unavailable" },
    },
  },
  handler: async c => {
    const userId = c.req.valid("param").id;
    const { container } = c.req.valid("query");
    const visible = await visibleFamilies(c);
    const actor = (await loadContentAccessActors(c, [userId])).get(userId);
    if (actor?.kind !== "member") throw new HTTPException(404);
    const roles = [...actor.roleIds];
    const [row] = container
      ? await c
          .get("db")
          .select({ family: containers.definitionId })
          .from(containers)
          .where(eq(containers.id, container))
          .limit(1)
      : [];
    const family = visible.find(value => value.id === row?.family);
    const state = family ? await loadContentAccessFamilyState(c, family) : null;
    const chain = state ? contentAccessChainOf(state, String(container)) : null;
    if (container && !chain) throw new HTTPException(404);
    const resources = contentContainerScopeResources(
      (chain ?? []).map(item => ({ id: Number(item.id) })),
    );
    const scoped = state ? requirementsOfScope(state, String(container)) : null;
    const access = scoped
      ? CONTENT_ACCESS_ACTIONS.map(action => {
          const rules = scoped(action);
          return {
            action,
            allowed: decideContentAccess(actor, rules).allowed,
            guest: decideContentAccess({ kind: "guest" }, rules).allowed,
            requirements: rules.map(rule => ({
              ...rule,
              allowed: decideContentAccess(actor, [rule]).allowed,
              matched:
                rule.audience.mode === "roles"
                  ? rule.audience.roleIds.filter(role => roles.includes(role))
                  : [],
            })),
          };
        })
      : [];
    const staff = (
      await Promise.all(
        (["admin", "moderator"] as const).map(
          async type =>
            await explainStaff(c, type, userId, roles, family?.id, resources),
        ),
      )
    ).filter(item => item !== null);
    return c.json({ roles, access, staff }, 200, headers);
  },
});
