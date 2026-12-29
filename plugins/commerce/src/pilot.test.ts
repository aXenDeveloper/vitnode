import { describe, expect, it } from "vitest";

import { balances } from "./balances";
import { matches, quoteSchema } from "./schemas";
import { settlementState } from "./settlement";

describe("VIP sales ledger", () => {
  it("ties two charges and the renewal refund to one offer without mixing currencies", () => {
    const product = {
      name: "VIP",
      productId: 7,
      revision: 1,
      source: "core:role:50",
      currency: "PLN",
      quantity: 1,
      version: 1,
      seller: "owner",
      channel: "direct",
      store: "VitNode Store",
    };
    const provider = { providerId: "test", providerType: "fake" };
    const userId = 5;
    const orders = [
      { days: 30, amount: 4900 },
      { days: 90, amount: 11900 },
    ].map(({ days, amount }) => {
      const item = quoteSchema.parse({
        ...product,
        days,
        amount,
        variant: String(days),
      });
      const id = crypto.randomUUID();
      const order = { ...provider, id, state: "waiting", item };
      const payment = {
        ...provider,
        reference: "order:" + id,
        pluginId: "@vitnode/commerce",
        amount,
        currency: "pln",
        status: "succeeded",
        userId,
        livemode: false,
      };
      expect(settlementState(payment, order, userId)).toBe("accepted");
      expect(settlementState(payment, order, 2)).toBe("review");
      return { ...order, state: "paid" };
    });
    const [first, renewal] = orders;
    expect(matches(first.item, renewal.item)).toBe(false);
    const refund = { orderId: renewal.id, amount: 11900, status: "pending" };
    expect(balances(orders, [refund])[0].net).toBe(16800);
    const results = balances(
      [
        ...orders,
        { ...first, id: "third", item: { ...first.item, currency: "EUR" } },
      ],
      [{ ...refund, status: "succeeded" }],
    );
    expect(results).toEqual([
      { currency: "PLN", paid: 16800, returned: 11900, net: 4900 },
      { currency: "EUR", paid: 4900, returned: 0, net: 4900 },
    ]);
  });
});
