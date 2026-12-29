import type { Context } from "hono";

import type { EnvVitNode } from "@/middlewares/global.middleware";
import type { SSOCallbackOutcome } from "@/models/sso";

import { completeSignIn } from "@/models/user/complete-sign-in";

import { mfaRequiredBody } from "../../mfa/mfa.schema";

/** Signs the member in, or answers with the link offer or a second factor. */
export const answerSignIn = async (
  c: Context<EnvVitNode>,
  outcome: Extract<SSOCallbackOutcome, { kind: "link_required" | "signed_in" }>,
) => {
  if (outcome.kind === "link_required") {
    const { email, hasPassword, linkToken } = outcome;

    return c.json({ email, hasPassword, linkToken }, 409);
  }

  const result = await completeSignIn(c, {
    admin: false,
    method: "sso",
    userId: outcome.userId,
  });
  if (result.kind === "mfa_required")
    return c.json(mfaRequiredBody(result), 401);
  if (result.kind === "deletion_hold") return c.json(result.hold, 403);

  return c.json({ id: outcome.userId }, 200);
};
