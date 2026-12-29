import { core_role_settings as settings } from "@vitnode/api/database/role-settings";
import { core_roles as roles } from "@vitnode/api/database/roles";
import {
  core_users_role_grants as grants,
  core_users_secondary_roles as secondary,
  core_users as users,
} from "@vitnode/api/database/users";
import { defineRoleSettings } from "@vitnode/api/lib/role-settings";
import {
  extendedExpiry,
  isStaffRoleCondition,
  reverseRoleRenewal,
  RoleGrantsModel,
} from "@vitnode/api/models/role-grants";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import type { Db } from "./common";
import type { Handler } from "./registry";

import { manifest } from "../manifest.gen";
import { type Quote, quoteSchema } from "../schemas";

export const roleSettings = defineRoleSettings(manifest, {
  sales: { enabled: { type: "boolean", default: false, guests: false } },
});
const roleId = (source: string) =>
  /^core:role:[1-9]\d{0,8}$/.test(source) ? Number(source.slice(10)) : 0;
export const isForSale = async (db: Db, source: string) => {
  const id = roleId(source);
  if (!id) return false;
  const [row] = await db
    .select({ enabled: settings.value })
    .from(roles)
    .innerJoin(settings, eq(settings.roleId, roles.id))
    .where(
      and(
        eq(roles.id, id),
        eq(roles.default, false),
        eq(roles.guest, false),
        eq(settings.pluginId, manifest.id),
        eq(settings.key, "sales.enabled"),
        sql`not ${isStaffRoleCondition(id)}`,
      ),
    );
  return row?.enabled === true;
};
/** Resolve each member and role once, regardless of the number of terms on sale. */
export const rolePreviews = async (
  db: Db,
  userId: number,
  sources: string[],
) => {
  const ids = [...new Set(sources.map(roleId).filter(Boolean))];
  const byRole = new Map<number, Date | null>();
  const now = new Date();
  for (let start = 0; start < ids.length; start += 250) {
    const rows = await db
      .select({
        id: roles.id,
        enabled: settings.value,
        primary: users.roleId,
        secondary: secondary.roleId,
        active: grants.id,
        end: grants.expiresAt,
        slot: grants.slot,
      })
      .from(roles)
      .innerJoin(settings, eq(settings.roleId, roles.id))
      .innerJoin(users, eq(users.id, userId))
      .leftJoin(
        secondary,
        and(eq(secondary.userId, users.id), eq(secondary.roleId, roles.id)),
      )
      .leftJoin(
        grants,
        and(
          eq(grants.userId, users.id),
          eq(grants.roleId, roles.id),
          isNull(grants.endedAt),
        ),
      )
      .where(
        and(
          inArray(roles.id, ids.slice(start, start + 250)),
          eq(roles.default, false),
          eq(roles.guest, false),
          eq(settings.pluginId, manifest.id),
          eq(settings.key, "sales.enabled"),
          sql`not ${isStaffRoleCondition(settings.roleId)}`,
        ),
      );
    for (const row of rows) {
      if (
        row.enabled === true &&
        row.primary !== row.id &&
        row.slot !== "primary" &&
        (!(row.active || row.secondary) || row.end)
      )
        byRole.set(row.id, row.end);
    }
  }
  return (item: Quote) => {
    const current = byRole.get(roleId(item.source));
    if (current === undefined) return null;
    return extendedExpiry({ current, days: item.days, now }).toISOString();
  };
};
export const roleHandler: Handler = {
  available: isForSale,
  owner: "core",
  type: "role",
  version: 1,
  name: "grant",
  reverse: async (c, { key, userId }) => reverseRoleRenewal(c, userId, key),
  schema: quoteSchema.refine(q => !!roleId(q.source)),
  check: async (db, id, item) => {
    const preview = await rolePreviews(db, id, [item.source]);
    return !!preview(item);
  },
  execute: async (c, { key, userId, item }) => {
    const result = await new RoleGrantsModel(c).grant(
      {
        slot: "secondary",
        source: "purchase",
        sourceRef: key,
        userId,
        days: item.days,
        roleId: roleId(item.source),
      },
      async tx => isForSale(tx, item.source),
    );
    const end = result.expiresAt;
    if (!end) throw new Error("Missing role expiry");
    return (
      new Date(end.getTime() - item.days * 86400000).toISOString() +
      " – " +
      end.toISOString()
    );
  },
};
