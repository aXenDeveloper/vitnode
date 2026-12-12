import { describe, expect, it } from "vitest";

import { signTokenWithSecret, verifyTokenWithSecret } from "./signed-token";

const SECRET = "test-secret";
const NOW = new Date("2026-12-01T12:00:00.000Z");

describe("signed tokens", () => {
  it("accepts a token only for the purpose it was signed for", () => {
    const token = signTokenWithSecret(SECRET, {
      purpose: "newsletter_unsubscribe",
      sub: 42,
    });

    expect(
      verifyTokenWithSecret(SECRET, token, {
        purpose: "newsletter_unsubscribe",
      }),
    ).toEqual({ sub: 42 });
    expect(
      verifyTokenWithSecret(SECRET, token, {
        purpose: "newsletter_resubscribe",
      }),
    ).toBeNull();
  });

  it("rejects a token signed with another secret or edited", () => {
    const token = signTokenWithSecret(SECRET, { purpose: "p", sub: 1 });
    const [body, signature] = token.split(".");
    const forged = signTokenWithSecret("other", { purpose: "p", sub: 2 });

    expect(verifyTokenWithSecret("other", token, { purpose: "p" })).toBeNull();
    expect(
      verifyTokenWithSecret(SECRET, `${forged.split(".")[0]}.${signature}`, {
        purpose: "p",
      }),
    ).toBeNull();
    expect(
      verifyTokenWithSecret(
        SECRET,
        `${body}.${signature.startsWith("A") ? "B" : "A"}${signature.slice(1)}`,
        {
          purpose: "p",
        },
      ),
    ).toBeNull();
  });

  it("rejects an expired token", () => {
    const token = signTokenWithSecret(
      SECRET,
      { expiresInSeconds: 60, purpose: "p", sub: 1 },
      NOW,
    );

    expect(
      verifyTokenWithSecret(
        SECRET,
        token,
        { purpose: "p" },
        new Date(NOW.getTime() + 59_000),
      ),
    ).toEqual({ sub: 1 });
    expect(
      verifyTokenWithSecret(
        SECRET,
        token,
        { purpose: "p" },
        new Date(NOW.getTime() + 60_000),
      ),
    ).toBeNull();
  });
});
