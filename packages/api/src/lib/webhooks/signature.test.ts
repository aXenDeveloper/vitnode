import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import { generateWebhookSecret, signWebhookPayload } from "./signature";

describe("signWebhookPayload", () => {
  it("matches the Standard Webhooks test vector", async () => {
    await expect(
      signWebhookPayload({
        body: '{"test": 2432232314}',
        id: "msg_p5jXN8AQM9LWM0D4loKWxJek",
        secret: "whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw",
        timestamp: 1614265330,
      }),
    ).resolves.toBe("v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=");
  });

  it("verifies with the receiver example from the docs", async () => {
    const secret = generateWebhookSecret();
    const body = JSON.stringify({ data: { userId: 1 }, type: "user.created" });
    const signature = await signWebhookPayload({
      body,
      id: "7d3f8c1e-6a1b-4f0e-9b9a-2c1d5e4f6a7b",
      secret,
      timestamp: 1765531200,
    });
    const expected = createHmac(
      "sha256",
      Buffer.from(secret.replace(/^whsec_/, ""), "base64"),
    )
      .update(`7d3f8c1e-6a1b-4f0e-9b9a-2c1d5e4f6a7b.1765531200.${body}`)
      .digest("base64");

    expect(secret).toMatch(/^whsec_[A-Za-z0-9+/]{43}=$/);
    expect(signature).toBe(`v1,${expected}`);
  });
});
