import { describe, expect, it, vi } from "vitest";

import type { Ctx } from "./common";

import { readySellers } from "./connect";

const provider = { id: "stripe", sandbox: true, type: "stripe", connect: {} };
const linked = {
  sellerId: 7,
  providerId: "stripe",
  accountId: "acct_demo",
  detailsSubmitted: true,
  chargesEnabled: true,
  payoutsEnabled: true,
  transfersActive: true,
};

const directory = (providers: object[], rows: object[]) => {
  const where = vi.fn().mockResolvedValue(rows);
  const db = { select: () => ({ from: () => ({ where }) }) };
  const ctx = {
    get: (name: string) => (name === "db" ? db : { payments: { providers } }),
  } as unknown as Ctx;
  return { ctx, where };
};

describe("seller checkout readiness", () => {
  it("only offers connected sellers once every capability is available", async () => {
    const { ctx, where } = directory(
      [provider],
      [
        linked,
        { ...linked, sellerId: 8, chargesEnabled: false },
        { ...linked, sellerId: 9, transfersActive: false },
        { ...linked, sellerId: 10, payoutsEnabled: false },
        { ...linked, sellerId: 11, detailsSubmitted: false },
      ],
    );
    expect(await readySellers(ctx, [7, 7, 8, 9, 10, 11, 12])).toEqual(
      new Set([7]),
    );
    expect(where).toHaveBeenCalledTimes(1);
  });

  it("never redirects an active destination to the simulated provider", async () => {
    const { ctx } = directory(
      [
        { type: "fake", sandbox: true },
        { ...provider, id: "other" },
      ],
      [linked],
    );
    expect(await readySellers(ctx, [7, 8])).toEqual(new Set([8]));
  });

  it("ignores live providers and keeps lookups bounded", async () => {
    const { ctx, where } = directory(
      [{ ...provider, sandbox: false }],
      [linked],
    );
    expect(await readySellers(ctx, [])).toEqual(new Set());
    expect(where).not.toHaveBeenCalled();
    const ids = Array.from({ length: 251 }, (_, i) => i + 1);
    expect(await readySellers(ctx, ids)).toEqual(new Set());
    expect(where).toHaveBeenCalledTimes(2);
  });
});
