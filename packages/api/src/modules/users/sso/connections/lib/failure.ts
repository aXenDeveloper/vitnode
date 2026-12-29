import type { Context } from "hono";

import { SsoConnectionError } from "@/models/sso-connection";

export const ssoConnectionFailure = (c: Context, error: unknown) => {
  if (!(error instanceof SsoConnectionError)) throw error;

  return c.json({ error: error.code }, error.status);
};
