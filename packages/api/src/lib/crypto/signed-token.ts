import type { Context } from "hono";

import { z } from "zod";

import { signPayload, verifySignedPayload } from "@/lib/api/signed-token";
import { ensureServerSecret } from "@/lib/server-secret";

/** The `core_secrets` row that keys every token made here. */
export const SIGNED_TOKEN_SECRET_NAME = "signed_tokens";

/** What a token says: what it is for, about whom, and until when. */
export interface SignTokenArgs {
  /**
   * Seconds the token stays valid. Omit for a token that never expires, such
   * as a newsletter unsubscribe link that must still work years later.
   */
  expiresInSeconds?: number;
  /**
   * What the token may be used for, e.g. `"newsletter_unsubscribe"`. A token
   * is only accepted by a verifier asking for the same purpose, so one
   * signed for one link can never be replayed against another.
   */
  purpose: string;
  /** The subject, usually a user id. */
  sub: number | string;
}

const zodTokenPayload = z.object({
  exp: z.number().int().positive().optional(),
  p: z.string().min(1),
  s: z.union([z.number(), z.string()]),
});

/** {@link signToken} with an explicit secret and clock. Pure. */
export const signTokenWithSecret = (
  secret: string,
  { expiresInSeconds, purpose, sub }: SignTokenArgs,
  now: Date = new Date(),
): string =>
  signPayload(secret, {
    ...(expiresInSeconds === undefined
      ? {}
      : { exp: Math.floor(now.getTime() / 1000) + expiresInSeconds }),
    p: purpose,
    s: sub,
  });

/** {@link verifyToken} with an explicit secret and clock. Pure. */
export const verifyTokenWithSecret = (
  secret: string,
  token: string,
  { purpose }: { purpose: string },
  now: Date = new Date(),
): null | { sub: number | string } => {
  const payload = verifySignedPayload(secret, token, zodTokenPayload);
  if (!payload || payload.p !== purpose) return null;
  if (payload.exp !== undefined && payload.exp * 1000 <= now.getTime()) {
    return null;
  }

  return { sub: payload.s };
};

const secretOf = async (c: Context): Promise<string> =>
  await ensureServerSecret(c.get("db"), SIGNED_TOKEN_SECRET_NAME);

/**
 * Signs a stateless HMAC-SHA256 token for a link that must work without
 * signing in (an unsubscribe link, an undo button). The key is a server
 * secret created on first use in `core_secrets`, so tokens survive restarts
 * and work on every instance. The token is URL-safe; nothing is stored.
 *
 * Server-only.
 *
 * @example
 * ```ts
 * const token = await signToken(c, {
 *   purpose: "newsletter_unsubscribe",
 *   sub: user.id,
 * });
 * ```
 */
export const signToken = async (
  c: Context,
  args: SignTokenArgs,
): Promise<string> => signTokenWithSecret(await secretOf(c), args);

/**
 * Reads a token made by {@link signToken}, or returns `null` when it is
 * malformed, tampered with, expired or signed for another `purpose`. The
 * signature is compared in constant time. Never throws for a bad token.
 *
 * Server-only.
 *
 * @example
 * ```ts
 * const result = await verifyToken(c, token, {
 *   purpose: "newsletter_unsubscribe",
 * });
 * if (!result) return c.json({ error: "invalid_token" }, 400);
 * ```
 */
export const verifyToken = async (
  c: Context,
  token: string,
  args: { purpose: string },
): Promise<null | { sub: number | string }> =>
  verifyTokenWithSecret(await secretOf(c), token, args);
