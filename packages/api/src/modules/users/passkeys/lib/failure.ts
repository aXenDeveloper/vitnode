import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";

import { PasskeyError } from "@/models/passkey";

export const passkeyFailure = (c: Context, error: unknown) => {
  if (!(error instanceof PasskeyError)) throw error;

  return c.json({ error: error.code }, error.status);
};

export const requireSignedInUser = <User>(user: null | User): User => {
  if (!user) throw new HTTPException(401, { message: "Unauthorized" });

  return user;
};
