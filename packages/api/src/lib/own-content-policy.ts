import type { Context } from "hono";

import type { OwnContentPolicy } from "@/lib/own-content";

import { effectiveOwnContentPolicy } from "@/lib/own-content";
import { loadUserRoles } from "@/lib/user-roles";

const resolved = new WeakMap<Context, Promise<OwnContentPolicy>>();

const readPolicy = async (
  c: Context,
  user: { id: number; roleId: number },
): Promise<OwnContentPolicy> => {
  const roles = await loadUserRoles(c, user);

  return effectiveOwnContentPolicy(roles);
};

/**
 * What the member may do with content they wrote - edit (and for how long),
 * delete, hide, close - from their primary and secondary roles' settings. Read once
 * per request. Server-only.
 */
export const resolveOwnContentPolicy = async (
  c: Context,
  user: { id: number; roleId: number },
): Promise<OwnContentPolicy> => {
  const cached = resolved.get(c);
  if (cached) return await cached;

  const policy = readPolicy(c, user);
  resolved.set(c, policy);

  return await policy;
};
