import type { Context } from "hono";

import { z } from "@hono/zod-openapi";

import { AdminReauthThrottledError } from "@/models/admin-reauth";

/** `{ freshUntil }`: until when sensitive changes need no new confirmation. */
export const reauthSuccessSchema = z.object({ freshUntil: z.date() });

/** The documented refusals every confirmation route can answer with. */
export const REAUTH_ERROR_RESPONSES = {
  403: {
    content: {
      "application/json": {
        schema: z.object({ code: z.literal("ADMIN_REAUTH_FAILED") }),
      },
    },
    description:
      "The credential was not accepted (`ADMIN_REAUTH_FAILED`), or, with no body, the AdminCP session is missing or ended",
  },
  429: {
    content: {
      "application/json": {
        schema: z.object({ retryAfter: z.number() }),
      },
    },
    description:
      "Too many failed confirmations; `Retry-After` says how many seconds to wait",
  },
} as const;

/** Credentials and challenges are never cached by anything in between. */
export const noStore = (c: Context): void => {
  c.header("Cache-Control", "no-store");
};

/** Turns a spent failure budget into `429` with `Retry-After`; rethrows the rest. */
export const throttledResponse = (c: Context, error: unknown) => {
  if (!(error instanceof AdminReauthThrottledError)) throw error;
  c.header("Retry-After", String(error.retryAfterSeconds));

  return c.json({ retryAfter: error.retryAfterSeconds }, 429);
};
