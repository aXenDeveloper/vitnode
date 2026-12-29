import { describe, expect, it } from "vitest";

import { sameDestination } from "./provider";

describe("payment destination matching", () => {
  it("allows ordinary attempts without a connected account", () => {
    expect(sameDestination(null, undefined)).toBe(true);
  });
  it("requires the exact account and commission on retries and signed checkout events", () => {
    const split = { accountId: "acct_example", fee: 99 };
    expect(sameDestination(split, { ...split })).toBe(true);
    for (const other of [
      null,
      undefined,
      { ...split, fee: 0 },
      { ...split, accountId: "acct_other" },
    ]) {
      expect(sameDestination(split, other)).toBe(false);
      expect(sameDestination(other, split)).toBe(false);
    }
  });
});
