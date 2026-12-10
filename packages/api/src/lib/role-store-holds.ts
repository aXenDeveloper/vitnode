import type { Context } from "hono";

import { eq } from "drizzle-orm";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import { core_users, core_users_secondary_roles } from "@/database/users";

/** Every role a member holds: primary first, then secondary. */
export const holdsRoleIds = async (
  c: Context,
  userId: number,
): Promise<number[]> => {
  const db = (c as Context<EnvVitNode>).get("db");
  const [[user], secondary] = await Promise.all([
    db
      .select({ roleId: core_users.roleId })
      .from(core_users)
      .where(eq(core_users.id, userId))
      .limit(1),
    db
      .select({ roleId: core_users_secondary_roles.roleId })
      .from(core_users_secondary_roles)
      .where(eq(core_users_secondary_roles.userId, userId)),
  ]);

  return [...(user ? [user.roleId] : []), ...secondary.map(row => row.roleId)];
};
