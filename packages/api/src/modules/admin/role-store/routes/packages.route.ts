import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { and, asc, count, eq, inArray, isNull, max } from "drizzle-orm";

import { buildRoute } from "@/builders";
import {
  core_role_package_purchases,
  core_role_packages,
} from "@/database/role-automation";
import { core_roles } from "@/database/roles";
import { core_users_role_grants } from "@/database/users";
import {
  rolePackageCreatedEvent,
  rolePackageDeletedEvent,
  rolePackageUpdatedEvent,
} from "@/events/roles";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { isRoleStoreEnabled, roleStoreProviders } from "@/lib/role-store";
import { isStaffRole } from "@/models/role-grants";
import { errorSchema, json } from "@/modules/moderation/moderation.schema";

import { loadRoleRefs } from "../lib/role-refs";
import {
  zodPackageIdParams,
  zodRolePackage,
  zodRolePackageInput,
} from "../role-store.schema";

const TARGET = "role_package";
const permission = coreStaffPermissions.admin.roles.canManageStore;

type PackageInput = z.infer<typeof zodRolePackageInput>;

/** Checks a package against the installation; an error code or `null`. */
const checkPackage = async (
  c: Context,
  body: PackageInput,
): Promise<null | string> => {
  if (!isRoleStoreEnabled(c)) return "payments_not_configured";
  if (
    body.providerId !== null &&
    !roleStoreProviders(c).some(provider => provider.id === body.providerId)
  ) {
    return "invalid_provider";
  }
  const ids = [...new Set([body.roleId, ...body.buyerRoleIds])];
  const roles = await c
    .get("db")
    .select({ guest: core_roles.guest, id: core_roles.id })
    .from(core_roles)
    .where(inArray(core_roles.id, ids));
  if (roles.length !== ids.length) return "invalid_role";
  if (roles.find(role => role.id === body.roleId)?.guest) return "invalid_role";
  if (await isStaffRole(c.get("db"), body.roleId)) return "staff_role";

  return null;
};

const errorStatus = (error: string) =>
  error === "payments_not_configured" ? (409 as const) : (400 as const);

export const listRolePackagesAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "get",
    path: "/packages",
    description: "Every role store package, in shop order (Admin only)",
    responses: {
      200: json(z.object({ packages: z.array(zodRolePackage) }), "Packages"),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const db = c.get("db");
    const rows = await db
      .select()
      .from(core_role_packages)
      .orderBy(asc(core_role_packages.position), asc(core_role_packages.id));
    const ids = rows.map(row => row.id);
    const [sales, holders, roleRef] = await Promise.all([
      ids.length
        ? db
            .select({
              packageId: core_role_package_purchases.packageId,
              total: count(),
            })
            .from(core_role_package_purchases)
            .where(
              and(
                inArray(core_role_package_purchases.packageId, ids),
                eq(core_role_package_purchases.status, "paid"),
              ),
            )
            .groupBy(core_role_package_purchases.packageId)
        : Promise.resolve([] as { packageId: null | number; total: number }[]),
      rows.length
        ? db
            .select({
              roleId: core_users_role_grants.roleId,
              total: count(),
            })
            .from(core_users_role_grants)
            .where(
              and(
                // Every running grant of the role: a purchase that extended a
                // grant from elsewhere keeps that grant's source.
                isNull(core_users_role_grants.endedAt),
                inArray(
                  core_users_role_grants.roleId,
                  rows.map(row => row.roleId),
                ),
              ),
            )
            .groupBy(core_users_role_grants.roleId)
        : Promise.resolve([] as { roleId: number; total: number }[]),
      loadRoleRefs(
        c,
        rows.map(row => row.roleId),
      ),
    ]);
    const salesOf = new Map(sales.map(row => [row.packageId, row.total]));
    const holdersOf = new Map(holders.map(row => [row.roleId, row.total]));

    return c.json(
      {
        packages: rows.map(row => ({
          activeHolders: holdersOf.get(row.roleId) ?? 0,
          allowExtend: row.allowExtend,
          amount: row.amount,
          buyerRoleIds: row.buyerRoleIds,
          createdAt: row.createdAt,
          currency: row.currency,
          description: row.description,
          durationDays: row.durationDays,
          enabled: row.enabled,
          id: row.id,
          position: row.position,
          providerId: row.providerId,
          role: roleRef(row.roleId),
          roleId: row.roleId,
          sales: salesOf.get(row.id) ?? 0,
          slot: row.slot,
          updatedAt: row.updatedAt,
        })),
      },
      200,
    );
  },
});

const mutationErrors = {
  400: json(errorSchema, "Invalid role, provider, or a role with staff powers"),
  403: { description: "Access Denied" },
  409: json(errorSchema, "No payment provider is configured"),
};

export const createRolePackageAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "post",
    path: "/packages",
    description: "Add a package to the role store (Admin only)",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: zodRolePackageInput } },
      },
    },
    responses: {
      201: json(z.object({ id: z.number() }), "Package created"),
      ...mutationErrors,
    },
  },
  handler: async c => {
    const body = c.req.valid("json");
    const error = await checkPackage(c, body);
    if (error) return c.json({ error }, errorStatus(error));

    const id = await c.get("db").transaction(async tx => {
      const [last] = await tx
        .select({ position: max(core_role_packages.position) })
        .from(core_role_packages);
      const [row] = await tx
        .insert(core_role_packages)
        .values({ ...body, position: (last?.position ?? -1) + 1 })
        .returning({ id: core_role_packages.id });
      if (!row) throw new Error("Inserting a role package returned no row.");
      await writeAuditLog(
        c,
        {
          action: "role_package.created",
          metadata: { amount: body.amount, currency: body.currency },
          target: { id: row.id, label: String(row.id), type: TARGET },
        },
        tx,
      );

      return row.id;
    });
    await c.get("events").emit(rolePackageCreatedEvent, { packageId: id });

    return c.json({ id }, 201);
  },
});

export const updateRolePackageAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "put",
    path: "/packages/{id}",
    description:
      "Edit a role store package. Purchases already made keep their price and duration (Admin only)",
    request: {
      params: zodPackageIdParams,
      body: {
        required: true,
        content: { "application/json": { schema: zodRolePackageInput } },
      },
    },
    responses: {
      200: json(z.object({ id: z.number() }), "Package updated"),
      404: json(errorSchema, "Package not found"),
      ...mutationErrors,
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const error = await checkPackage(c, body);
    if (error) return c.json({ error }, errorStatus(error));

    const found = await c.get("db").transaction(async tx => {
      const [existing] = await tx
        .select()
        .from(core_role_packages)
        .where(eq(core_role_packages.id, id))
        .for("update")
        .limit(1);
      if (!existing) return false;
      await tx
        .update(core_role_packages)
        .set(body)
        .where(eq(core_role_packages.id, id));
      await writeAuditLog(
        c,
        {
          action: "role_package.updated",
          changes: auditDiff({
            after: body,
            before: existing,
            include: Object.keys(body) as (keyof typeof existing)[],
          }),
          target: { id, label: String(id), type: TARGET },
        },
        tx,
      );

      return true;
    });
    if (!found) return c.json({ error: "not_found" }, 404);
    await c.get("events").emit(rolePackageUpdatedEvent, { packageId: id });

    return c.json({ id }, 200);
  },
});

export const deleteRolePackageAdminRoute = buildRoute({
  adminStaffPermission: permission,
  route: {
    method: "delete",
    path: "/packages/{id}",
    description:
      "Remove a package from the role store. Members who bought it keep their role until it ends (Admin only)",
    request: { params: zodPackageIdParams },
    responses: {
      200: json(z.object({ id: z.number() }), "Package deleted"),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Package not found"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const found = await c.get("db").transaction(async tx => {
      const [row] = await tx
        .delete(core_role_packages)
        .where(eq(core_role_packages.id, id))
        .returning({ id: core_role_packages.id });
      if (!row) return false;
      await writeAuditLog(
        c,
        {
          action: "role_package.deleted",
          target: { id, label: String(id), type: TARGET },
        },
        tx,
      );

      return true;
    });
    if (!found) return c.json({ error: "not_found" }, 404);
    await c.get("events").emit(rolePackageDeletedEvent, { packageId: id });

    return c.json({ id }, 200);
  },
});
