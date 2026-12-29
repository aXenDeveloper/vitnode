import { Secret, TOTP } from "otpauth";
import { describe, expect, it } from "vitest";

import {
  acceptTotpCode,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  isRecoveryCodeShape,
  normalizeMfaCode,
  TOTP_PERIOD_SECONDS,
} from "./totp";

const NOW = Date.UTC(2026, 11, 12, 12, 0, 15);
const STEP = Math.floor(NOW / 1000 / TOTP_PERIOD_SECONDS);
const secret = generateTotpSecret();
const codeAt = (step: number) =>
  new TOTP({ secret: Secret.fromBase32(secret) }).generate({
    timestamp: step * TOTP_PERIOD_SECONDS * 1000,
  });

describe("acceptTotpCode", () => {
  it.each([-1, 0, 1])("accepts the code of step %i around now", offset => {
    expect(
      acceptTotpCode({
        code: codeAt(STEP + offset),
        lastUsedStep: null,
        now: NOW,
        secret,
      }),
    ).toBe(STEP + offset);
  });

  it.each([-2, 2])("refuses the code of step %i around now", offset => {
    expect(
      acceptTotpCode({
        code: codeAt(STEP + offset),
        lastUsedStep: null,
        now: NOW,
        secret,
      }),
    ).toBeNull();
  });

  it("never accepts a step at or before the last accepted one (replay)", () => {
    const code = codeAt(STEP);

    expect(
      acceptTotpCode({ code, lastUsedStep: STEP, now: NOW, secret }),
    ).toBeNull();
    expect(
      acceptTotpCode({
        code: codeAt(STEP - 1),
        lastUsedStep: STEP - 1,
        now: NOW,
        secret,
      }),
    ).toBeNull();
    expect(
      acceptTotpCode({ code, lastUsedStep: STEP - 1, now: NOW, secret }),
    ).toBe(STEP);
  });

  it("ignores spaces and refuses anything but six digits", () => {
    const code = codeAt(STEP);

    expect(
      acceptTotpCode({
        code: `${code.slice(0, 3)} ${code.slice(3)}`,
        lastUsedStep: null,
        now: NOW,
        secret,
      }),
    ).toBe(STEP);
    expect(
      acceptTotpCode({
        code: `${code}0`,
        lastUsedStep: null,
        now: NOW,
        secret,
      }),
    ).toBeNull();
  });
});

describe("recovery codes", () => {
  it("are ten distinct codes of 50 bits each", () => {
    const codes = generateRecoveryCodes();

    expect(new Set(codes).size).toBe(10);
    for (const code of codes) {
      expect(isRecoveryCodeShape(normalizeMfaCode(code))).toBe(true);
    }
  });

  it("hash the same however they are typed", async () => {
    const [code = ""] = generateRecoveryCodes();

    expect(await hashRecoveryCode(` ${code.toUpperCase()} `)).toBe(
      await hashRecoveryCode(code),
    );
  });
});
