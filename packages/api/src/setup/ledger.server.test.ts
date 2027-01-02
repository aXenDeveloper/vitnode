import { describe, expect, it } from "vitest";

import { SetupLedger } from "./ledger.server";

const open = (records: { key: string; targetId: number }[] = []) => {
  const saved: { key: string; targetId: number }[] = [];
  const ledger = new SetupLedger(records, async record => {
    saved.push(record);

    return Promise.resolve();
  });

  return { ledger, saved };
};

describe("SetupLedger", () => {
  it("knows an item in the next run, whatever its case", async () => {
    const { ledger, saved } = open();
    await ledger.remember(["topic", 3, "Best legends"], 12);
    const next = open(saved).ledger;

    expect(ledger.isLaterRun).toBe(false);
    expect(next.isLaterRun).toBe(true);
    expect(next.idOf(["topic", 3, "best legends "])).toBe(12);
    expect(next.idOf(["topic", 4, "Best legends"])).toBeUndefined();
  });

  it("keeps the first id of an item", async () => {
    const { ledger, saved } = open();
    await ledger.remember(["forum", null, "General"], 1);
    await ledger.remember(["forum", null, "General"], 2);

    expect(ledger.idOf(["forum", null, "General"])).toBe(1);
    expect(saved).toHaveLength(1);
  });
});
