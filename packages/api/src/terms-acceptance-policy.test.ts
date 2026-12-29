import { describe, expect, it } from "vitest";

import {
  findWriteRoutesExemptFromTerms,
  resolveRouteTermsAcceptance,
} from "./lib/route";
import { newBuildPluginApiCore } from "./plugin";

/**
 * Member writes a pending Terms acceptance must not block: signing in, out
 * and up, recovery, accepting the Terms, data rights, machine endpoints and
 * counters guests can call too. Everything else that writes is enforced by
 * default; adding a line here is a deliberate decision.
 */
const EXEMPT = [
  // Authentication and recovery.
  "DELETE /users/sign_out",
  "POST /users/sign_in",
  "POST /users/sign_in/cancel-deletion",
  "POST /users/sign_in/mfa",
  "POST /users/sign_in/mfa/rotation",
  "POST /users/mfa/confirm",
  "POST /users/mfa/confirm/passkey",
  "POST /users/mfa/confirm/passkey/options",
  "POST /users/sign_up",
  "POST /users/change-password",
  "POST /users/reset-password",
  "POST /users/verify-email",
  "POST /users/verify-email/resend",
  "DELETE /users/devices/:publicId",
  "POST /users/passkeys/sign-in",
  "POST /users/passkeys/sign-in/options",
  "POST /users/passkeys/admin-sign-in",
  "POST /users/passkeys/admin-sign-in/options",
  "POST /users/sso/:providerId",
  "POST /users/sso/:providerId/link",
  "POST /users/sso/pending/:providerId/confirm",
  "POST /users/sso/pending/:providerId/email",
  // Legal: clearing the policy itself, and an informational notice.
  "POST /legal/terms/accept",
  // Data rights stay available while acceptance is pending.
  "POST /users/me/account-deletion",
  "DELETE /users/me/account-deletion",
  // Refusing or withdrawing cookie consent never waits for the Terms.
  "PUT /privacy/consent",
  "DELETE /privacy/consent",
  // Machine endpoints (cron secret, provider signatures).
  "POST /cron",
  "POST /payments/webhooks/:providerId",
  // Reading and counters that guests use too.
  "POST /content/views",
  "POST /content/translations/lookup",
  "PUT /content/translations/preference",
  "POST /search/popularity",
  "POST /users/presence/batch",
  "POST /users/presence/heartbeat",
].sort();

describe("Terms acceptance route policy", () => {
  it.each([
    ["get", undefined, "exempt"],
    ["head", undefined, "exempt"],
    ["post", undefined, "enforce"],
    ["delete", undefined, "enforce"],
    ["get", "enforce", "enforce"],
    ["patch", "exempt", "exempt"],
  ] as const)("%s with %s resolves to %s", (method, declared, expected) => {
    expect(resolveRouteTermsAcceptance(method, declared)).toBe(expected);
  });

  it("enforces every core member write except the listed exemptions", () => {
    expect(findWriteRoutesExemptFromTerms(newBuildPluginApiCore.hono)).toEqual(
      EXEMPT,
    );
  });
});
