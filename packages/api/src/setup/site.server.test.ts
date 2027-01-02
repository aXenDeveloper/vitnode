import { describe, expect, it, vi } from "vitest";

import type { SetupAccounts } from "./accounts.server";

import { SetupRequestError } from "./client.server";
import { SetupLedger } from "./ledger.server";
import { SetupReport } from "./report";
import { createSetupSite } from "./site.server";

const open = async (earlier: (number | string)[][] = []) => {
  const records: { key: string; targetId: number }[] = [];
  const save = async (record: { key: string; targetId: number }) => {
    records.push(record);

    return Promise.resolve();
  };
  const first = new SetupLedger([], save);
  for (const key of earlier) await first.remember(["@acme/faq", ...key], 7);

  const report = new SetupReport();
  const client = { for: () => client };
  const site = createSetupSite({
    accounts: { admin: client } as unknown as SetupAccounts,
    ledger: new SetupLedger([...records], save),
    locale: "en",
    pluginId: "@acme/faq",
    report,
  });

  return { report, site };
};

const refused = async (): Promise<number> =>
  Promise.reject(
    new SetupRequestError(403, "forbidden", "POST /topics", "topic"),
  );

describe("once", () => {
  it("asks nothing and writes nothing for an item of an earlier run", async () => {
    const { site } = await open([["question", "Why?"]]);
    const find = vi.fn(async () => Promise.resolve(undefined));
    const write = vi.fn(async () => Promise.resolve(8));

    await expect(
      site.once({ find, key: ["question", "Why?"], write }),
    ).resolves.toBe(7);
    expect(find).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });

  it("takes an item the site has from before", async () => {
    const { site } = await open();
    const write = vi.fn(async () => Promise.resolve(8));

    await expect(
      site.once({
        find: async () => Promise.resolve(5),
        key: ["question", "Why?"],
        write,
      }),
    ).resolves.toBe(5);
    expect(write).not.toHaveBeenCalled();
  });

  it("stops the first run on a refusal, and skips it on a later one", async () => {
    const item = { key: ["topic", "New"], write: refused };
    await expect((await open()).site.once(item)).rejects.toThrow();

    const later = await open([["topic", "Old"]]);
    await expect(later.site.once(item)).resolves.toBeUndefined();
    expect(later.report.skipped).toHaveLength(1);
  });
});
