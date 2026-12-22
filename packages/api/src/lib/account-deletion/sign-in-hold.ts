import type { Context } from "hono";

import { HTTPException } from "hono/http-exception";
import { createHmac } from "node:crypto";
import { z } from "zod";

import type { EnvVitNode } from "@/middlewares/global.middleware";

import {
  AccountHeldError,
  assertCanAuthenticate,
  bindAuthProof,
} from "@/lib/account-holds/auth-state";
import { signPayload, verifySignedPayload } from "@/lib/api/signed-token";
import { ensureServerSecret } from "@/lib/server-secret";
import { readPasswordState } from "@/models/user/password-guard";

import { cancelAccountDeletion, findOpenAccountDeletion } from "./requests";

export const ACCOUNT_DELETION_PENDING = "account_deletion_pending";

export const ACCOUNT_DELETION_HOLD_SECRET_NAME = "account_deletion_hold";

export const ACCOUNT_DELETION_HOLD_TTL_MS = 10 * 60_000;

export const zodAccountDeletionHold = z.object({
  error: z.literal(ACCOUNT_DELETION_PENDING),
  scheduledAt: z.date(),
  token: z.string(),
});

export type AccountDeletionHold = z.infer<typeof zodAccountDeletionHold>;

const zodHoldTokenPayload = z.object({
  binding: z.string(),
  aud: z.literal("account-deletion-hold"),
  d: z.number().int().positive(),
  exp: z.number().int().positive(),
  /** The account's auth revision. A token minted before it existed has none. */
  r: z.number().int().nonnegative().optional(),
  u: z.number().int().positive(),
});

const holdSecret = async (c: Context<EnvVitNode>): Promise<string> =>
  await ensureServerSecret(c.get("db"), ACCOUNT_DELETION_HOLD_SECRET_NAME);

// Do not put a reusable password hash in a signed (readable) browser token.
const binding = (secret: string, passwordHash: null | string) =>
  createHmac("sha256", secret)
    .update("hold:" + (passwordHash ?? ""))
    .digest("base64url");

export const holdSignInForAccountDeletion = async (
  c: Context<EnvVitNode>,
  userId: number,
): Promise<AccountDeletionHold | null> => {
  const deletion = await findOpenAccountDeletion(c, userId);
  if (!deletion) return null;

  const [state, secret, revision] = await Promise.all([
    readPasswordState(c, userId),
    holdSecret(c),
    assertCanAuthenticate(c, userId),
  ]);
  const expiresAt = Date.now() + ACCOUNT_DELETION_HOLD_TTL_MS;

  return {
    error: ACCOUNT_DELETION_PENDING,
    scheduledAt: deletion.scheduledAt,
    token: signPayload(secret, {
      binding: binding(secret, state.passwordHash),
      aud: "account-deletion-hold",
      d: deletion.id,
      exp: Math.floor(expiresAt / 1000),
      r: revision,
      u: userId,
    }),
  };
};

export const assertNoAccountDeletion = async (
  c: Context<EnvVitNode>,
  userId: number,
): Promise<void> => {
  if (await findOpenAccountDeletion(c, userId)) {
    throw new HTTPException(403);
  }
};

export const releaseAccountDeletionHold = async (
  c: Context<EnvVitNode>,
  token: string,
) => {
  const secret = await holdSecret(c);
  const payload = verifySignedPayload(secret, token, zodHoldTokenPayload);
  if (!payload || payload.exp * 1000 <= Date.now()) return null;

  const state = await readPasswordState(c, payload.u);
  if (!state || payload.binding !== binding(secret, state.passwordHash))
    return null;
  const deletion = await findOpenAccountDeletion(c, payload.u);
  if (deletion?.id !== payload.d) return null;

  // The token proves a sign-in, not a release: a hold placed since it was
  // minted leaves the deletion as scheduled, even once that hold is over.
  bindAuthProof(c, payload.u, { revision: payload.r ?? 0 });
  try {
    if (!(await cancelAccountDeletion(c, payload.u, { byMember: true }))) {
      return null;
    }
  } catch (error) {
    if (error instanceof AccountHeldError) return null;

    throw error;
  }

  return state;
};
