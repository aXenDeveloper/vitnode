import type { Context } from "hono";

import { RoleGrantError } from "@/models/role-grants";

/** Answers a {@link RoleGrantError} with its status and code; rethrows anything else. */
export const grantErrorResponse = (c: Context, error: unknown) => {
  if (!(error instanceof RoleGrantError)) throw error;

  return c.json({ error: error.code }, error.status);
};
