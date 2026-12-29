import type { Context } from "hono";

import { getRoleSetting } from "@vitnode/api/lib/get-role-setting";

import { roleSettings } from "@/role-settings";

/** What a member's roles allow with polls, together. */
export interface ForumPollGrants {
  canCreate: boolean;
  canVote: boolean;
}

/**
 * The signed-in member's poll grants: the Forum role settings Start polls and
 * Vote in polls, over their primary and secondary roles. Guests - and
 * suspended members, who reach routes as guests - get none. Server-only.
 */
export const resolvePollGrants = async (
  c: Context,
): Promise<ForumPollGrants> => {
  const [canCreate, canVote] = await Promise.all([
    getRoleSetting(c, roleSettings.polls.start),
    getRoleSetting(c, roleSettings.polls.vote),
  ]);

  return { canCreate, canVote };
};
