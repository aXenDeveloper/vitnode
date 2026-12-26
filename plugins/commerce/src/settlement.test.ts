import { expect, it } from "vitest";

import { settlementState } from "./settlement";
it("accepts only the first matching confirmed payment for the pinned instance", () => {
  const provider = { providerId: "main", providerType: "stripe" };
  const o = {
    ...provider,
    id: "1",
    state: "waiting",
    item: { currency: "PLN", amount: 4900 },
  };
  const p = {
    ...provider,
    userId: 2,
    pluginId: "@vitnode/commerce",
    reference: "order:1",
    currency: "pln",
    amount: 4900,
    status: "succeeded",
    livemode: false,
  };
  expect(settlementState(p, o, 2)).toBe("accepted");
  expect(settlementState(p, { ...o, state: "paid" }, 2)).toBe("overpaid");
  for (const patch of [
    { status: "pending" },
    { userId: 1 },
    { amount: 1 },
    { currency: "usd" },
    { providerId: "other" },
    { livemode: true },
    { pluginId: "other" },
    { reference: "order:2" },
  ])
    expect(settlementState({ ...p, ...patch }, o, 2)).toBe("review");
});
