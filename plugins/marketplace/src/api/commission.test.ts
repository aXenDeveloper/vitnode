import { describe, expect, it } from "vitest";

import { balances, commission } from "./commission";
describe("seller settlement", () => {
  it("ties every partial refund to the original rate and zeroes the last cent", () => {
    expect([19900, 14900, 0].map(amount => commission(amount, 1000))).toEqual([
      1990, 1490, 0,
    ]);
    expect(commission(5, 1000)).toBe(1);
    expect(commission(99999999, 10000)).toBe(99999999);
    expect(commission(10000, 0)).toBe(0);
    for (const bps of [-1, 0.5, 10001])
      expect(() => commission(5, bps)).toThrow();
  });
  it("isolates currencies, pending claims, disputes and already routed transfers", () => {
    const sale = {
      currency: "PLN",
      amount: 1000,
      refunded: 0,
      fee: 100,
      held: false,
      automatic: false,
    };
    const payout = { currency: "PLN", amount: 400 };
    expect(
      balances(
        [
          sale,
          { ...sale, held: true },
          { ...sale, automatic: true },
          { ...sale, currency: "EUR" },
        ],
        [
          { ...payout, status: "requested" },
          { ...payout, status: "rejected" },
        ],
      ),
    ).toEqual([
      {
        currency: "PLN",
        gross: 3000,
        refunded: 0,
        fees: 300,
        available: 500,
        held: 900,
        paid: 900,
        pending: 400,
      },
      {
        currency: "EUR",
        gross: 1000,
        refunded: 0,
        fees: 100,
        available: 900,
        held: 0,
        paid: 0,
        pending: 0,
      },
    ]);
  });
  it("shows a negative balance when a sale is refunded after payout", () => {
    expect(
      balances(
        [
          {
            amount: 19900,
            refunded: 19900,
            currency: "PLN",
            fee: 0,
            automatic: false,
            held: false,
          },
        ],
        [{ currency: "PLN", amount: 17910, status: "paid" }],
      )[0]?.available,
    ).toBe(-17910);
  });
});
