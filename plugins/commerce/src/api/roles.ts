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
import { and, eq, isNull, sql } from "drizzle-orm";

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
export const roleExpiry = async (db: Db, userId: number, item: Quote) => {
  const id = roleId(item.source);
  if (!id || !(await isForSale(db, item.source))) return null;
  const [row] = await db
    .select({
      primary: users.roleId,
      secondary: secondary.roleId,
      active: grants.id,
      end: grants.expiresAt,
      slot: grants.slot,
    })
    .from(users)
    .leftJoin(
      secondary,
      and(eq(secondary.userId, users.id), eq(secondary.roleId, id)),
    )
    .leftJoin(
      grants,
      and(
        eq(grants.userId, users.id),
        eq(grants.roleId, id),
        isNull(grants.endedAt),
      ),
    )
    .where(eq(users.id, userId));
  if (
    !row ||
    row.primary === id ||
    row.slot === "primary" ||
    ((row.active || row.secondary) && !row.end)
  )
    return null;
  return extendedExpiry({
    current: row.end,
    days: item.days,
    now: new Date(),
  }).toISOString();
};
export const roleHandler: Handler = {
  available: isForSale,
  owner: "core",
  type: "role",
  version: 1,
  name: "grant",
  reverse: async (c, { key, userId }) => reverseRoleRenewal(c, userId, key),
  schema: quoteSchema.refine(q => !!roleId(q.source)),
  check: async (db, id, item) => !!(await roleExpiry(db, id, item)),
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
