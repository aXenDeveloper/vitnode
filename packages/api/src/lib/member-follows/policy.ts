import type { Context } from "hono";

import { mostGenerousLimit } from "@/lib/reactions/policy";
import { loadUserRoles } from "@/lib/user-roles";

/**
 * Members someone may follow at once, from all their roles: the most generous
 * role wins, `null` is unlimited. Server-only.
 */
export const maxFollowingOf = async (
  c: Context,
  user: { id: number; roleId: number },
): Promise<null | number> =>
  mostGenerousLimit(
    (await loadUserRoles(c, user)).map(role => role.maxFollowing),
  );
