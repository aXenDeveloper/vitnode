import { describe, expect, it } from "vitest";

import {
  mfaRotationResultFromStatus,
  mfaSignInResultFromStatus,
} from "./mfa-contract";

const CODES = ["aaaaa-bbbbb", "ccccc-ddddd"];
const SCHEDULED_AT = "2027-01-24T12:00:00.000Z";
const TOKEN = "synthetic-hold-token";
const HOLD = {
  error: "account_deletion_pending",
  scheduledAt: SCHEDULED_AT,
  token: TOKEN,
};
const SIGN_IN_AGAIN = { status: "sign_in_again" };

describe("the answer to the first code of a new authenticator", () => {
  it.each<[string, unknown, object]>([
    ["a session", { id: 7, status: "signed_in" }, { status: "signed_in" }],
    [
      "a scheduled deletion",
      { hold: HOLD, status: "deletion_hold" },
      {
        hold: { scheduledAt: new Date(SCHEDULED_AT), token: TOKEN },
        status: "deletion_hold",
      },
    ],
    ["no session", SIGN_IN_AGAIN, SIGN_IN_AGAIN],
    ["a hold without its token", { status: "deletion_hold" }, SIGN_IN_AGAIN],
    ["an outcome from a newer server", { status: "new" }, SIGN_IN_AGAIN],
    ["something malformed", "signed_in", SIGN_IN_AGAIN],
    ["nothing", undefined, SIGN_IN_AGAIN],
  ])("keeps the recovery codes with %s", (_, signIn, expected) => {
    expect(
      mfaRotationResultFromStatus(201, { recoveryCodes: CODES, signIn }),
    ).toEqual({ ok: true, recoveryCodes: CODES, signIn: expected });
  });

  it.each([
    [201, "expired"],
    [400, "invalid"],
    [403, "expired"],
    [409, "expired"],
    [429, "rate_limited"],
    [500, "server_error"],
  ])("reads a %i without codes as %s", (status, reason) => {
    expect(mfaRotationResultFromStatus(status)).toEqual({ ok: false, reason });
  });
});

describe("the answer to a code of an imported authenticator", () => {
  const body = {
    error: "mfa_rotation_required",
    expiresAt: SCHEDULED_AT,
    rotationToken: "synthetic-rotation-token",
    secret: "A".repeat(32),
    uri: "otpauth://totp/Site:jan",
  };

  it("carries the new secret on", () => {
    const { rotationToken, secret, uri } = body;

    expect(mfaSignInResultFromStatus(401, body)).toEqual({
      ok: false,
      reason: "rotation_required",
      rotation: { rotationToken, secret, uri },
    });
  });

  it.each([
    ["without a token", { ...body, rotationToken: undefined }],
    ["with another error", { ...body, error: "mfa_required" }],
  ])("is an error %s", (_, malformed) => {
    expect(mfaSignInResultFromStatus(401, malformed)).toEqual({
      ok: false,
      reason: "server_error",
    });
  });
});
