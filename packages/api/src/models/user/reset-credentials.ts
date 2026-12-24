import type { Context } from "hono";

import { eq } from "drizzle-orm";

import { core_mfa_challenges } from "@/database/mfa";
import { core_users_passkey_challenges } from "@/database/passkeys";
import { revokeAccountRecoveryTokens } from "@/lib/recovery-tokens";

import { deleteSessionRows } from "../session-revoke";
import { clearPasswordAttempts, sessionAttemptKey } from "./password-attempts";

/** Runs with the password update. The caller publishes revocations after commit. */
export const resetCredentials = async (
  tx: Omit<Context["var"]["db"], "$client">,
  user: { email: string; id: number },
) => {
  await revokeAccountRecoveryTokens(tx, user.id);
  await tx
    .delete(core_mfa_challenges)
    .where(eq(core_mfa_challenges.userId, user.id));
  await tx
    .delete(core_users_passkey_challenges)
    .where(eq(core_users_passkey_challenges.userId, user.id));
  await clearPasswordAttempts(tx, user.email);
  await clearPasswordAttempts(tx, sessionAttemptKey(user.id));
  return await deleteSessionRows(tx, { userId: user.id });
};
