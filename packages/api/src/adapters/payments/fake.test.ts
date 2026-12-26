import { expect, it } from "vitest";

import { FakePaymentAdapter } from "./fake";
it("redelivers a signed test payment and credits one renewal only once", async () => {
  const provider = FakePaymentAdapter({
    id: "test",
    webhookSecret: "local-only",
  });
  const args = {
    paymentId: crypto.randomUUID(),
    amount: 11900,
    currency: "pln",
    description: "VIP",
    idempotencyKey: "checkout",
    successUrl: "https://example.test/ok",
    cancelUrl: "https://example.test/cancel",
    expiresAt: new Date(),
  };
  const { checkoutId } = await provider.createCheckout(args);
  expect((await provider.createCheckout(args)).checkoutId).toBe(checkoutId);
  const event = provider.settle(checkoutId, "succeeded");
  const verify = async () =>
    await provider.verifyWebhook({
      body: new TextEncoder().encode(event.body),
      headers: new Headers(event.headers),
    });
  expect(await verify()).toEqual(await verify());
  expect((await provider.retrieveCheckout?.(checkoutId))?.status).toBe(
    "succeeded",
  );
  const request = { amount: 11900, checkoutId, key: "refund" };
  expect(await provider.refunds?.create(request)).toEqual(
    await provider.refunds?.create(request),
  );
  expect(await provider.refunds?.list(checkoutId)).toHaveLength(1);
  await expect(
    provider.refunds?.create({ ...request, key: "new" }),
  ).rejects.toThrow();
});
