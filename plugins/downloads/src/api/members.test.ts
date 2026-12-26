import { Context } from "hono";
import { describe, expect, it, vi } from "vitest";

import type { Ctx } from "./common";

import { activate, claim, deactivate, download } from "./members";
import { readResources } from "./read";

const viewer = (headers?: Record<string, string>): Ctx =>
  new Context(
    new Request(
      "https://example.test/api/@vitnode/downloads/catalog/1/download",
      { headers },
    ),
  );

describe("private delivery", () => {
  it("denies guests before touching storage or the database", async () => {
    const c = viewer();
    for (const action of [
       async () => download(c, 1),
       async () => activate(c, 1, "Home"),
       async () => deactivate(c, 1),
       async () => claim(c, 1),
       async () => readResources(c, "library"),
    ])
      await expect(action()).rejects.toMatchObject({ status: 401 });
  });

  it.each([
    ["sec-purpose", "prefetch"],
    ["sec-fetch-site", "cross-site"],
  ])("does not count an unsolicited download (%s)", async (header, value) => {
    const c = viewer({ [header]: value });
    c.set("user", { id: 12 } as NonNullable<Ctx["var"]["user"]>);
    await expect(download(c, 1)).rejects.toMatchObject({ status: 403 });
  });

  it("cancels the private stream if an intervening refund blocked the grant", async () => {
    const c = viewer();
    c.set("user", { id: 12 } as NonNullable<Ctx["var"]["user"]>);
    const grant = {
      id: 1,
      downloadFrom: new Date(0),
      updatesUntil: null,
      downloadUntil: null,
      refundPending: false,
      revokedAt: null,
    };
    const release = {
      id: 2,
      editionId: 4,
      key: "private-key",
      name: "release.zip",
      mimeType: "application/zip",
      publishedAt: new Date(0),
    };
    const locked = vi
      .fn()
      .mockResolvedValueOnce([release])
      .mockResolvedValueOnce([{ ...grant, refundPending: true }]);
    const tx = {
      select: () => ({ from: () => ({ where: () => ({ for: locked }) }) }),
      insert: vi.fn(),
    };
    const db = {
      select: () => ({
        from: () => ({
          innerJoin: () => ({ where: () => [release] }),
          where: () => ({ orderBy: () => [grant] }),
        }),
      }),
      transaction: async (run: (database: typeof tx) => Promise<void>) =>
        run(tx),
    };
    c.set("db", db as unknown as Ctx["var"]["db"]);
    const cancel = vi.fn();
    const openFile = vi.fn().mockResolvedValue({
      body: new ReadableStream({ cancel }),
      size: 12,
    });
    c.set("storage", { openFile } as unknown as Ctx["var"]["storage"]);
    await expect(download(c, release.id)).rejects.toMatchObject({
      status: 404,
    });
    expect(openFile).toHaveBeenCalledWith({
      key: release.key,
      visibility: "private",
    });
    expect(cancel).toHaveBeenCalledOnce();
    expect(tx.insert).not.toHaveBeenCalled();
    expect(c.res.headers.has("content-disposition")).toBe(false);
  });
});
