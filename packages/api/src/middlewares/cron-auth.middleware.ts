import type { Context, Next } from "hono";

import { HTTPException } from "hono/http-exception";

import { verifyServiceSecret } from "@/lib/service-secrets.server";

/**
 * `Bearer <secret>`, or nothing.
 *
 * Matched as a *prefix* rather than stripped with `replace`, which removed the
 * first `"Bearer "` found anywhere in the header - so `"x Bearer y"` parsed as a
 * credential, and a secret that happened to contain the word lost part of
 * itself.
 */
const bearerToken = (header: string | undefined): string | undefined => {
  if (!header) return undefined;
  const match = /^Bearer (.+)$/.exec(header);

  return match?.[1];
};

/**
 * Lets a request through only with `Authorization: Bearer <key>` matching
 * `VITNODE_CRON_SECRET` (or its previous key before the deadline; the shared
 * `CRON_SECRET` in legacy mode). Compared in constant time.
 *
 * Every refusal is the same generic `403`, whether the endpoint is disabled
 * or the key is wrong: the caller learns nothing about the configuration.
 * Operators see the actual state in AdminCP → Advanced → Cron.
 */
export const cronAuthMiddleware = () => {
  return async (c: Context, next: Next) => {
    const providedSecret = bearerToken(c.req.header("authorization"));

    if (!verifyServiceSecret("cron", providedSecret)) {
      throw new HTTPException(403, { message: "Invalid cron authorization" });
    }

    await next();
  };
};
