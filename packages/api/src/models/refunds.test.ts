import { expect, it } from "vitest";

import type { ProviderRefund, RefundAdapter } from "@/lib/payments/provider";

import { remainingAmount } from "./refunds";
it("reserves pending refunds, releases failures and rediscovers the same external operation", async () => {
  const rows = new Map<string, ProviderRefund>();
  const adapter: RefundAdapter = {
    create: async ({ amount, key }) => {
      const result: ProviderRefund = rows.get(key) ?? {
        key,
        id: crypto.randomUUID(),
        amount,
        status: "pending",
        currency: "pln",
      };
      rows.set(key, result);
      return await Promise.resolve(result);
    },
    list: async () => await Promise.resolve([...rows.values()]),
  };
  const args = { key: "op", amount: 1900, checkoutId: "test" };
  const first = await adapter.create(args);
  expect(await adapter.create(args)).toEqual(first);
  const pending = await adapter.list(args.checkoutId);
  expect(remainingAmount(4900, pending)).toBe(3000);
  expect(remainingAmount(4900, [{ ...first, status: "failed" }])).toBe(4900);
  expect(remainingAmount(4900, [{ ...first, status: "succeeded" }])).toBe(3000);
});
