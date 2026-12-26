import { expect, it } from "vitest";

import type { Ctx, Db } from "./common";

import { quoteSchema } from "../schemas";
import { executeAction, type Handler, registry, selfService } from "./registry";
it("replays the same operation after a lost receipt and keeps independent steps", async () => {
  const effects = new Set<string>();
  const h: Handler = {
    owner: "test",
    type: "trial",
    version: 1,
    name: "grant",
    schema: quoteSchema,
    check: async () => await Promise.resolve(true),
    execute: async (_, op) => {
      const replay = effects.has(op.key);
      effects.add(op.key);
      if (!replay) throw new Error("lost receipt");
      return await Promise.resolve(op.key);
    },
  };
  const item = quoteSchema.parse({
    name: "Trial",
    source: "test:trial:1",
    version: 1,
    quantity: 1,
    variant: "VIP",
    productId: 3,
    revision: 1,
    days: 1,
    currency: "PLN",
    amount: 0,
    seller: "owner",
    store: "Shop",
    channel: "direct",
  });
  const engine = registry([h, { ...h, name: "notify" }]);
  expect(engine.plan(item.source)).toHaveLength(2);
  expect(engine.plan("missing:trial:1")).toHaveLength(0);
  const run = async () =>
    await executeAction(h, {} as Ctx, { item, userId: 2, key: "order:0" });
  await expect(run()).rejects.toThrow("lost receipt");
  expect(await run()).toBe("order:0");
  expect(effects.size).toBe(1);
});

it("requires a single reversible action with a member refund policy", async () => {
  const grant: Handler = {
    owner: "example",
    type: "edition",
    version: 1,
    name: "grant",
    available: async (_db, source) =>
      Promise.resolve(source === "example:edition:42"),
    schema: quoteSchema,
    check: async () => Promise.resolve(true),
    execute: async () => Promise.resolve("license"),
    autoRefund: {
      reserve: async () => Promise.resolve(true),
      cancel: async () => Promise.resolve(),
    },
  };
  const reversible = {
    ...grant,
    name: "registered",
    reverse: async () => Promise.resolve(true),
  };
  const { entries, available } = registry([grant, reversible]);
  const db = {} as Db;
  expect(await available(db, "example:edition:41")).toBe(false);
  expect(await available(db, "example:edition:42")).toBe(true);
  expect(await available(db, "missing:edition:42")).toBe(false);
  const a = "example:edition:1:registered";
  const b = "example:edition:1:grant";
  expect(selfService(entries, [a])).toBe(grant.autoRefund);
  expect(selfService(entries, [a, b])).toBeUndefined();
  expect(selfService(entries, [b])).toBeUndefined();
  expect(
    selfService(entries, ["removed:edition:1:registered"]),
  ).toBeUndefined();
});
